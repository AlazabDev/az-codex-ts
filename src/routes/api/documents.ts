import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { streamText } from "ai";
import { getSupabaseEnv, getSupabaseServiceRoleKey } from "@/integrations/supabase/env";
import type { Database } from "@/integrations/supabase/types";
import {
  DOCUMENT_BUCKET,
  buildDocumentPrompt,
  buildDocumentStreamErrorMarker,
  documentRunInputSchema,
  documentRunKey,
  documentRunMetaKey,
  toDocumentRunSummary,
  type DocumentRunRecord,
  type DocumentRunSummary,
} from "@/lib/documents";
import { authenticateDocumentRequest, documentJsonError } from "@/lib/documents-api.server";
import { documentErrorCode, resolveDocumentModel } from "@/lib/ai/document-model.server";

async function persistDocumentRun(userId: string, record: DocumentRunRecord) {
  const { url, publishableKey } = getSupabaseEnv();
  const serviceRoleKey = getSupabaseServiceRoleKey();
  if (!url || !serviceRoleKey) {
    console.error("[documents] persistence is not configured");
    return;
  }

  // Storage inserts are performed by the trusted server for the verified owner's
  // folder; the path never comes from the client.
  const admin = createClient<Database>(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
  });
  const bucket = admin.storage.from(DOCUMENT_BUCKET);
  const summary = toDocumentRunSummary(record);
  const [full, meta] = await Promise.all([
    bucket.upload(
      documentRunKey(userId, record.id),
      new Blob([JSON.stringify(record)], { type: "application/json" }),
      { contentType: "application/json", upsert: true },
    ),
    bucket.upload(
      documentRunMetaKey(userId, record.id),
      new Blob([JSON.stringify(summary as DocumentRunSummary)], { type: "application/json" }),
      { contentType: "application/json", upsert: true },
    ),
  ]);
  if (full.error || meta.error) {
    console.error(
      "[documents] failed to save document run",
      full.error?.message ?? meta.error?.message,
    );
  }
}

export const Route = createFileRoute("/api/documents")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authResult = await authenticateDocumentRequest(request);
        if ("response" in authResult) return authResult.response;
        const auth = authResult.auth;

        let payload: unknown;
        try {
          payload = await request.json();
        } catch {
          return documentJsonError(400, "طلب غير صالح.");
        }

        const parsed = documentRunInputSchema.safeParse(payload);
        if (!parsed.success) {
          const message = parsed.error.issues[0]?.message ?? "بيانات الطلب غير صالحة.";
          return documentJsonError(400, message);
        }
        const input = parsed.data;

        const modelInfo = resolveDocumentModel();
        if (!modelInfo) {
          return documentJsonError(503, "خدمة الذكاء الاصطناعي غير مهيأة حالياً. حاول لاحقاً.");
        }

        const built = buildDocumentPrompt({
          tool: input.tool,
          title: input.document.title,
          text: input.document.text,
          options: input.options,
        });

        const runId = crypto.randomUUID();
        const createdAt = new Date().toISOString();
        let streamFailure: unknown = null;

        const result = streamText({
          model: modelInfo.model,
          system: built.system,
          prompt: built.prompt,
          temperature: built.temperature,
          maxOutputTokens: built.maxOutputTokens,
          abortSignal: request.signal,
          onError: ({ error }) => {
            streamFailure = error;
          },
          onFinish: async ({ text, finishReason }) => {
            const finish = String(finishReason ?? "stop");
            if (!text.trim() || finish === "error") return;
            const record: DocumentRunRecord = {
              id: runId,
              title: input.document.title,
              tool: input.tool,
              sourceKind: input.document.sourceKind,
              sourceName: input.document.sourceName ?? null,
              sourceChars: input.document.text.length,
              text: input.document.text,
              options: input.options,
              result: text,
              model: modelInfo.modelId,
              createdAt,
              finishedAt: new Date().toISOString(),
              finishReason: finish,
              truncated: finish === "length",
            };
            try {
              await persistDocumentRun(auth.userId, record);
            } catch (error) {
              console.error("[documents] persist failed", error);
            }
          },
        });

        const encoder = new TextEncoder();
        const body = new ReadableStream<Uint8Array>({
          async start(controller) {
            try {
              for await (const chunk of result.textStream) {
                if (chunk) controller.enqueue(encoder.encode(chunk));
              }
              if (streamFailure && !request.signal.aborted) {
                console.error("[documents] generation failed", streamFailure);
                controller.enqueue(
                  encoder.encode(buildDocumentStreamErrorMarker(documentErrorCode(streamFailure))),
                );
              }
            } catch (error) {
              if (!request.signal.aborted) {
                console.error("[documents] generation failed", error);
                try {
                  controller.enqueue(
                    encoder.encode(buildDocumentStreamErrorMarker(documentErrorCode(error))),
                  );
                } catch {
                  // The client disconnected before the error marker could be written.
                }
              }
            } finally {
              try {
                controller.close();
              } catch {
                // The stream is already closed or cancelled.
              }
            }
          },
          cancel() {
            // The request abort signal stops the model call when the client disconnects.
          },
        });

        return new Response(body, {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Document-Run-Id": runId,
            "X-Document-Model": modelInfo.modelId,
          },
        });
      },
    },
  },
});
