import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { createOpenAI } from "@ai-sdk/openai";
import {
  ollamaCapabilities,
  ollamaChatModel,
  ollamaErrorMessage,
  validateOllamaAttachments,
} from "@/lib/ai/ollama.server";
import { convertToModelMessages, stepCountIs, streamText, type UIMessage } from "ai";
import { foundryConfigured, foundryProvider } from "@/lib/ai/foundry.server";
import { benchTools, benchToolsEnabled } from "@/lib/ai/bench-tools.server";
import { integrationTools } from "@/lib/ai/integration-tools.server";
import type { Database, Json } from "@/integrations/supabase/types";
import { getSupabaseEnv } from "@/integrations/supabase/env";
import { parseAgentSettings, agentPreferencePrompt } from "@/lib/agent-settings";
import { AGENT_DOMAIN_KNOWLEDGE } from "@/lib/agent-knowledge";
import { parseAgents, resolveAgent } from "@/lib/agents";
import { collectNewToolCalls, providerForModel } from "@/lib/execution";
import { finishExecutionRun, startExecutionRun } from "@/lib/ai/execution-log.server";
import {
  CHAT_ATTACHMENT_BUCKET,
  CHAT_ATTACHMENT_URL_TTL_SECONDS,
  refreshOwnedChatMessageAttachments,
} from "@/lib/chat-attachments";
import { reconcileChatMessages } from "@/lib/chat-message-security";

const SYSTEM = `أنت AzCodex، وكيل هندسة وتشغيل ذكي لمجموعة العزب (Alazab Group).
تساعد في تطوير البرمجيات، Frappe و ERPNext، Git، البنية التحتية، والتشخيص.
أجب بلغة المستخدم (العربية افتراضياً)، بوضوح واحترافية، واستخدم Markdown وكتل الكود عند الحاجة.
نبّه دائماً قبل أي عملية خطرة في بيئة الإنتاج (مثل drop-site أو reinstall أو restore).

## الرسوم البيانية
عندما يطلب المستخدم رسماً بيانياً أو تكون البيانات الرقمية أوضح كرسم (مقارنات، اتجاهات، نسب)، أخرج كتلة كود بلغة chart تحتوي JSON صالحاً فقط، وستُعرض كرسم تفاعلي:
\`\`\`chart
{"type":"bar","title":"عنوان","description":"وصف اختياري","xKey":"name","series":[{"key":"sales","label":"المبيعات"}],"stacked":false,"data":[{"name":"يناير","sales":400},{"name":"فبراير","sales":600}]}
\`\`\`
- type: bar | line | area | pie | donut. للدائري استخدم سلسلة واحدة (قيمة لكل شريحة).
- يمكن إضافة عدة سلاسل للمقارنة. القيم أرقام وليست نصوصاً. لا تضع تعليقات داخل JSON.
- لا تقل إنك لا تستطيع رسم المخططات؛ أنت تستطيع عبر هذه الصيغة. أضف شرحاً موجزاً قبل الرسم أو بعده.`;

function json(status: number, error: string) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function chatErrorMessage(err: unknown) {
  const msg = String((err as Error)?.message ?? err);
  if (msg.includes("402")) return "نفد رصيد الذكاء الاصطناعي.";
  if (msg.includes("429")) return "تم تجاوز حد الطلبات، حاول بعد قليل.";
  return "تعذر إكمال الرد.";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isConversationMessage(value: unknown): value is UIMessage {
  if (!isRecord(value)) return false;
  return (
    typeof value["id"] === "string" &&
    (value["role"] === "user" || value["role"] === "assistant") &&
    Array.isArray(value["parts"])
  );
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        if (!token) return json(401, "يجب تسجيل الدخول");

        const { url: supabaseUrl, publishableKey: supabaseKey } = getSupabaseEnv();
        if (!supabaseUrl || !supabaseKey) return json(500, "إعدادات الخادم غير مكتملة.");

        const supabase = createClient<Database>(
          supabaseUrl,
          supabaseKey,
          {
            global: { headers: { Authorization: `Bearer ${token}` } },
            auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
          },
        );
        const { data: userData, error: userErr } = await supabase.auth.getUser(token);
        if (userErr || !userData.user) return json(401, "جلسة غير صالحة");
        const userId = userData.user.id;
        const settings = parseAgentSettings(userData.user.user_metadata["agent_settings"]);
        if (!settings.enabled) return json(403, "اتصال الوكيل متوقف؛ فعّله من الإعدادات.");

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return json(400, "طلب غير صالح");
        }
        if (!isRecord(body)) return json(400, "طلب غير صالح");
        const submittedMessages = body["messages"];
        const threadId = body["threadId"];
        if (
          !Array.isArray(submittedMessages) ||
          !submittedMessages.every(isConversationMessage) ||
          typeof threadId !== "string" ||
          !threadId
        ) {
          return json(400, "طلب غير صالح");
        }
        const agentId = typeof body["agentId"] === "string" ? body["agentId"] : undefined;
        const agent = resolveAgent(
          parseAgents(userData.user.user_metadata["agents"]),
          agentId,
        );

        const { data: thread } = await supabase
          .from("threads")
          .select("id,title")
          .eq("id", threadId)
          .maybeSingle();
        if (!thread) return json(404, "المحادثة غير موجودة");

        const { data: storedRows, error: storedError } = await supabase
          .from("messages")
          .select("sdk_id,role,parts")
          .eq("thread_id", threadId)
          .eq("user_id", userId)
          .order("created_at", { ascending: true });
        if (storedError) return json(500, "تعذر تحميل سجل المحادثة");
        const storedMessages: UIMessage[] = [];
        for (const row of storedRows ?? []) {
          const stored = { id: row.sdk_id, role: row.role, parts: row.parts };
          if (!isConversationMessage(stored)) return json(500, "سجل المحادثة غير صالح");
          storedMessages.push(stored);
        }
        const trustedMessages = reconcileChatMessages(
          storedMessages,
          submittedMessages,
        );
        if (!trustedMessages) return json(400, "تحتوي المحادثة على رسائل غير موثقة");
        let messages: UIMessage[];
        try {
          messages = await refreshOwnedChatMessageAttachments(
            trustedMessages,
            userId,
            threadId,
            async (path) => {
              const { data: signed, error } = await supabase.storage
                .from(CHAT_ATTACHMENT_BUCKET)
                .createSignedUrl(path, CHAT_ATTACHMENT_URL_TTL_SECONDS);
              return error ? null : signed?.signedUrl ?? null;
            },
          );
        } catch {
          return json(503, "تعذر الوصول إلى مرفق سابق في المحادثة");
        }

        // Route directly to the selected provider; never silently fall back.
        const isFoundry = agent.model === "foundry";
        const isOpenAI = agent.model.startsWith("openai/");
        const isGemini = agent.model.startsWith("google/");
        const isDeepSeek = agent.model.startsWith("deepseek/");
        if (isFoundry && !foundryConfigured()) return json(503, "Foundry credentials are not configured");
        if (isOpenAI && !process.env["OPENAI_API_KEY"]) return json(503, "OpenAI credentials are not configured");
        if (isGemini && !process.env["GEMINI_API_KEY"]) return json(503, "Gemini credentials are not configured");
        if (isDeepSeek && !process.env["DEEPSEEK_API_KEY"]) return json(503, "DeepSeek credentials are not configured");
        const useOllama = agent.model.startsWith("ollama/");
        let ollama: Awaited<ReturnType<typeof ollamaCapabilities>> | undefined;
        if (useOllama) {
          try {
            ollama = await ollamaCapabilities(agent.model, request.signal);
            validateOllamaAttachments(messages, ollama.vision);
          } catch (error) {
            return json(503, ollamaErrorMessage(error));
          }
        }
        const model = useOllama
          ? ollamaChatModel(agent.model)
          : isFoundry
          ? foundryProvider(agent.foundryAgent ?? (agent.id === "azcodex" ? "az-agent-sol" : `az-agent-${agent.id}`), agent.foundryVersion).responses("foundry-agent")
          : isOpenAI
            ? createOpenAI({ apiKey: process.env["OPENAI_API_KEY"]! }).responses(agent.model.slice("openai/".length))
            : isGemini
              ? createOpenAI({
                  apiKey: process.env["GEMINI_API_KEY"]!,
                  baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
                }).chat(agent.model.slice("google/".length))
              : isDeepSeek
                ? createOpenAI({
                    apiKey: process.env["DEEPSEEK_API_KEY"]!,
                    baseURL: "https://api.deepseek.com/v1",
                  }).chat(agent.model.slice("deepseek/".length))
                : null;
        if (!model) return json(400, "Unsupported agent provider");

        const runId = await startExecutionRun(supabase, {
          ownerId: userId,
          threadId,
          provider: providerForModel(agent.model),
          modelId: agent.model,
          metadata: { agentId: agent.id, source: "chat" },
        });

        const result = streamText({
          model,
          ...(agent.benchTools && benchToolsEnabled(userId) && (!useOllama || ollama?.tools)
            ? { tools: benchTools(userId), stopWhen: stepCountIs(15) }
            : {}),
          system: SYSTEM + "\n\n" + AGENT_DOMAIN_KNOWLEDGE + "\n\n" + agentPreferencePrompt(settings)
            + (agent.instructions ? `\n\nدور الوكيل «${agent.name}» (لا يتجاوز قواعد السلامة):\n${agent.instructions}` : ""),
          messages: await convertToModelMessages(messages),
          abortSignal: request.signal,
          providerOptions: isOpenAI ? {
            openai: {
              forceReasoning: true,
              reasoningEffort: "medium",
              reasoningSummary: "auto",
              store: false,
              include: ["reasoning.encrypted_content"],
            },
          } : {},
        });

        const response = result.toUIMessageStreamResponse({
          originalMessages: messages,
          sendReasoning: true,
          onError: (err) => {
            console.error("chat error", err);
            const message = useOllama ? ollamaErrorMessage(err) : chatErrorMessage(err);
            if (runId) {
              void finishExecutionRun(supabase, {
                ownerId: userId,
                runId,
                status: "failed",
                errorMessage: message,
              });
            }
            return message;
          },
          onFinish: async ({ messages: all }) => {
            const rows = all.map((m) => ({
              thread_id: threadId,
              user_id: userId,
              sdk_id: m.id,
              role: m.role,
              parts: JSON.parse(JSON.stringify(m.parts)) as NonNullable<Json>,
            }));
            const { error } = await supabase
              .from("messages")
              .upsert(rows, { onConflict: "thread_id,sdk_id" });
            if (error) console.error("save messages failed", error);
            const update: { updated_at: string; title?: string } = {
              updated_at: new Date().toISOString(),
            };
            if (thread.title === "محادثة جديدة") {
              const first = all.find((m) => m.role === "user");
              const text = first?.parts
                .map((p) => (p.type === "text" ? p.text : ""))
                .join(" ")
                .trim();
              if (text) update.title = text.slice(0, 60);
            }
            const { error: tErr } = await supabase
              .from("threads")
              .update(update)
              .eq("id", threadId);
            if (tErr) console.error("update thread failed", tErr);
            if (runId) {
              await finishExecutionRun(supabase, {
                ownerId: userId,
                runId,
                status: "completed",
                toolCalls: collectNewToolCalls(messages, all),
              });
            }
          },
        });
        return response;
      },
    },
  },
});
