import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { getSupabaseEnv } from "@/integrations/supabase/env";
import { logMcpToolCall } from "@/lib/ai/execution-log.server";
import {
  handleMcpMessage,
  mcpParseError,
  toMcpHttpResponse,
  type JsonRpcResponse,
} from "@/lib/mcp/protocol";
import { mcpTools } from "@/lib/mcp/tools.server";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}

function jsonRpcErrorResponse(status: number, response: JsonRpcResponse) {
  return new Response(JSON.stringify(response), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function bearerToken(request: Request) {
  return (
    request.headers
      .get("authorization")
      ?.replace(/^Bearer\s+/i, "")
      .trim() || null
  );
}

function originAllowed(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host =
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    new URL(request.url).host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function methodNotAllowed() {
  return jsonResponse(
    405,
    { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Method not allowed; use POST." } },
    { Allow: "POST" },
  );
}

export const Route = createFileRoute("/api/mcp")({
  server: {
    handlers: {
      GET: () => methodNotAllowed(),
      DELETE: () => methodNotAllowed(),
      POST: async ({ request }) => {
        if (!originAllowed(request)) return jsonResponse(403, { error: "Origin not allowed" });

        const token = bearerToken(request);
        if (!token) {
          return jsonResponse(
            401,
            { error: "Authentication required" },
            { "WWW-Authenticate": "Bearer" },
          );
        }

        const { url: supabaseUrl, publishableKey: supabaseKey } = getSupabaseEnv();
        if (!supabaseUrl || !supabaseKey)
          return jsonResponse(500, { error: "Server configuration is incomplete" });

        const supabase = createClient<Database>(supabaseUrl, supabaseKey, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
        });

        const { data: userData, error: userError } = await supabase.auth.getUser(token);
        if (userError || !userData.user) {
          return jsonResponse(401, { error: "Invalid session" }, { "WWW-Authenticate": "Bearer" });
        }
        const userId = userData.user.id;

        let message: unknown;
        try {
          message = await request.json();
        } catch {
          return jsonRpcErrorResponse(400, mcpParseError());
        }

        const tools = await mcpTools(userId);
        const response = await handleMcpMessage(message, {
          listTools: () => tools,
          onToolCall: async (event) => {
            const metaThread = event.meta?.["threadId"];
            const headerThread = request.headers.get("x-thread-id") ?? undefined;
            const threadId = typeof metaThread === "string" ? metaThread : headerThread;
            if (!threadId || !UUID_PATTERN.test(threadId)) return;
            const { data: thread } = await supabase
              .from("threads")
              .select("id")
              .eq("id", threadId)
              .maybeSingle();
            if (!thread) return;
            await logMcpToolCall(supabase, {
              ownerId: userId,
              threadId,
              toolName: event.name,
              args: event.args,
              ok: event.ok,
              result: event.result,
              ...(event.error === undefined ? {} : { error: event.error }),
            });
          },
        });

        return toMcpHttpResponse(response, request.headers.get("accept"));
      },
    },
  },
});
