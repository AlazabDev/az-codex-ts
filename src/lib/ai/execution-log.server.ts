import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { summarizeResult, type ExecutionToolCall } from "@/lib/execution";

type Supabase = SupabaseClient<Database>;

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error ?? "unknown error");
}

export async function recordExecutionEvent(
  client: Supabase,
  input: { ownerId: string; runId: string; eventType: string; payload: NonNullable<Json> },
): Promise<void> {
  try {
    const { error } = await client.from("az_execution_events").insert({
      owner_id: input.ownerId,
      run_id: input.runId,
      event_type: input.eventType,
      payload: input.payload,
    });
    if (error) console.error("[execution] failed to record event", error.message);
  } catch (error) {
    console.error("[execution] failed to record event", describeError(error));
  }
}

export async function logToolCall(
  client: Supabase,
  input: { ownerId: string; runId: string; call: ExecutionToolCall },
): Promise<void> {
  const summary = summarizeResult(input.call.result);
  const inputSummary = summarizeResult(input.call.input ?? {}, 1000);
  const payload: Json = {
    toolCallId: input.call.toolCallId,
    ok: input.call.status === "completed",
    preview: summary.preview,
    truncated: summary.truncated,
    inputPreview: inputSummary.preview,
  };
  try {
    const { error } = await client.from("az_tool_calls").insert({
      owner_id: input.ownerId,
      run_id: input.runId,
      tool_id: input.call.toolName.slice(0, 120),
      status: input.call.status,
      result: payload,
    });
    if (error) console.error("[execution] failed to log tool call", error.message);
  } catch (error) {
    console.error("[execution] failed to log tool call", describeError(error));
  }
}

export async function startExecutionRun(
  client: Supabase,
  input: {
    ownerId: string;
    threadId: string;
    provider: string;
    modelId?: string | null;
    agentId?: string | null;
    metadata?: Json;
  },
): Promise<string | null> {
  const id = crypto.randomUUID();
  try {
    const { error } = await client.from("az_execution_runs").insert({
      id,
      owner_id: input.ownerId,
      thread_id: input.threadId,
      provider: input.provider,
      model_id: input.modelId ?? null,
      agent_id: input.agentId ?? null,
      status: "running",
      metadata: input.metadata ?? {},
    });
    if (error) {
      console.error("[execution] failed to start run", error.message);
      return null;
    }
  } catch (error) {
    console.error("[execution] failed to start run", describeError(error));
    return null;
  }
  await recordExecutionEvent(client, {
    ownerId: input.ownerId,
    runId: id,
    eventType: "run_started",
    payload: {
      provider: input.provider,
      model: input.modelId ?? null,
      agent: input.agentId ?? null,
    },
  });
  return id;
}

export async function finishExecutionRun(
  client: Supabase,
  input: {
    ownerId: string;
    runId: string;
    status: "completed" | "failed" | "cancelled";
    errorMessage?: string;
    toolCalls?: ExecutionToolCall[];
  },
): Promise<void> {
  const errorMessage = input.errorMessage?.slice(0, 500) ?? null;
  try {
    const { error } = await client
      .from("az_execution_runs")
      .update({
        status: input.status,
        finished_at: new Date().toISOString(),
        error_message: errorMessage,
      })
      .eq("id", input.runId)
      .eq("owner_id", input.ownerId);
    if (error) console.error("[execution] failed to finish run", error.message);
  } catch (error) {
    console.error("[execution] failed to finish run", describeError(error));
  }

  const toolCalls = input.toolCalls ?? [];
  for (const call of toolCalls) {
    await logToolCall(client, { ownerId: input.ownerId, runId: input.runId, call });
  }

  await recordExecutionEvent(client, {
    ownerId: input.ownerId,
    runId: input.runId,
    eventType: input.status === "completed" ? "run_finished" : "run_failed",
    payload: {
      status: input.status,
      error: errorMessage,
      tools: toolCalls.map((call) => ({ name: call.toolName, status: call.status })),
    },
  });
}

/** Record a single MCP tool invocation as its own execution run. */
export async function logMcpToolCall(
  client: Supabase,
  input: {
    ownerId: string;
    threadId: string;
    toolName: string;
    args: unknown;
    ok: boolean;
    result?: unknown;
    error?: string;
  },
): Promise<void> {
  const runId = await startExecutionRun(client, {
    ownerId: input.ownerId,
    threadId: input.threadId,
    provider: "mcp",
    metadata: { source: "mcp", tool: input.toolName },
  });
  if (!runId) return;
  const call: ExecutionToolCall = {
    toolCallId: crypto.randomUUID(),
    toolName: input.toolName,
    status: input.ok ? "completed" : "failed",
    input: input.args ?? {},
    result: input.ok ? (input.result ?? null) : { error: input.error ?? "Tool execution failed" },
  };
  await finishExecutionRun(client, {
    ownerId: input.ownerId,
    runId,
    status: input.ok ? "completed" : "failed",
    ...(input.ok ? {} : { errorMessage: input.error ?? "Tool execution failed" }),
    toolCalls: [call],
  });
}
