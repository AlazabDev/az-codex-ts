import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { executionRunIdSchema, listExecutionsSchema } from "@/lib/backend-contract";
import type {
  ExecutionRun,
  ExecutionRunDetail,
  ExecutionRunList,
  ExecutionSummary,
} from "@/lib/executions";

type Supabase = SupabaseClient<Database>;

const RUN_COLUMNS =
  "id,thread_id,provider,model_id,agent_id,status,error_message,started_at,finished_at";

type RunRow = {
  id: string;
  thread_id: string;
  provider: string;
  model_id: string | null;
  agent_id: string | null;
  status: string;
  error_message: string | null;
  started_at: string;
  finished_at: string | null;
};

async function loadThreadTitles(client: Supabase, ownerId: string, ids: string[]) {
  const titles = new Map<string, string>();
  if (ids.length === 0) return titles;
  const { data, error } = await client
    .from("threads")
    .select("id,title")
    .eq("user_id", ownerId)
    .in("id", ids);
  if (error) throw new Error("Unable to load execution threads");
  for (const row of data) titles.set(row.id, row.title);
  return titles;
}

async function loadAgentNames(client: Supabase, ownerId: string, ids: string[]) {
  const names = new Map<string, string>();
  if (ids.length === 0) return names;
  const { data, error } = await client
    .from("az_agent_profiles")
    .select("id,name")
    .eq("owner_id", ownerId)
    .in("id", ids);
  if (error) throw new Error("Unable to load execution agents");
  for (const row of data) names.set(row.id, row.name);
  return names;
}

async function loadToolCallCounts(client: Supabase, ownerId: string, runIds: string[]) {
  const counts = new Map<string, { total: number; failed: number }>();
  if (runIds.length === 0) return counts;
  const { data, error } = await client
    .from("az_tool_calls")
    .select("run_id,status")
    .eq("owner_id", ownerId)
    .in("run_id", runIds)
    .limit(5000);
  if (error) throw new Error("Unable to load tool call counts");
  for (const call of data) {
    const entry = counts.get(call.run_id) ?? { total: 0, failed: 0 };
    entry.total += 1;
    if (call.status !== "succeeded") entry.failed += 1;
    counts.set(call.run_id, entry);
  }
  return counts;
}

async function enrichRuns(
  client: Supabase,
  ownerId: string,
  rows: RunRow[],
): Promise<ExecutionRun[]> {
  const threadIds = [...new Set(rows.map((row) => row.thread_id))];
  const agentIds = [
    ...new Set(rows.map((row) => row.agent_id).filter((id): id is string => Boolean(id))),
  ];
  const [titles, agents, callCounts] = await Promise.all([
    loadThreadTitles(client, ownerId, threadIds),
    loadAgentNames(client, ownerId, agentIds),
    loadToolCallCounts(
      client,
      ownerId,
      rows.map((row) => row.id),
    ),
  ]);
  return rows.map((row) => {
    const counts = callCounts.get(row.id);
    return {
      ...row,
      thread_title: titles.get(row.thread_id) ?? null,
      agent_name: row.agent_id ? (agents.get(row.agent_id) ?? null) : null,
      tool_call_count: counts?.total ?? 0,
      failed_tool_call_count: counts?.failed ?? 0,
    };
  });
}

async function countRuns(client: Supabase, ownerId: string, status?: string): Promise<number> {
  const base = client
    .from("az_execution_runs")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ownerId);
  const { count, error } = status ? await base.eq("status", status) : await base;
  if (error) throw new Error("Unable to summarize executions");
  return count ?? 0;
}

async function countToolCalls(client: Supabase, ownerId: string): Promise<number> {
  const { count, error } = await client
    .from("az_tool_calls")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ownerId);
  if (error) throw new Error("Unable to summarize executions");
  return count ?? 0;
}

async function loadSummary(client: Supabase, ownerId: string): Promise<ExecutionSummary> {
  const [total, succeeded, failed, running, toolCalls] = await Promise.all([
    countRuns(client, ownerId),
    countRuns(client, ownerId, "succeeded"),
    countRuns(client, ownerId, "failed"),
    countRuns(client, ownerId, "running"),
    countToolCalls(client, ownerId),
  ]);
  return { total, succeeded, failed, running, toolCalls };
}

async function loadProviders(client: Supabase, ownerId: string): Promise<string[]> {
  const { data, error } = await client
    .from("az_execution_runs")
    .select("provider")
    .eq("owner_id", ownerId)
    .limit(1000);
  if (error) throw new Error("Unable to load execution providers");
  return [...new Set(data.map((row) => row.provider))].sort();
}

export const listExecutions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(listExecutionsSchema)
  .handler(async ({ data, context }): Promise<ExecutionRunList> => {
    const {
      data: rows,
      error,
      count,
    } = await context.supabase
      .from("az_execution_runs")
      .select(RUN_COLUMNS, { count: "exact" })
      .eq("owner_id", context.userId)
      .match({
        ...(data.status ? { status: data.status } : {}),
        ...(data.provider ? { provider: data.provider } : {}),
      })
      .order("started_at", { ascending: false })
      .order("id", { ascending: false })
      .range(data.offset, data.offset + data.limit - 1);
    if (error) throw new Error("Unable to list executions");

    const [runs, summary, providers] = await Promise.all([
      enrichRuns(context.supabase, context.userId, rows ?? []),
      loadSummary(context.supabase, context.userId),
      loadProviders(context.supabase, context.userId),
    ]);
    return { runs, total: count ?? 0, providers, summary };
  });

export const getExecution = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(executionRunIdSchema)
  .handler(async ({ data, context }): Promise<ExecutionRunDetail> => {
    const { data: run, error } = await context.supabase
      .from("az_execution_runs")
      .select(`${RUN_COLUMNS},metadata`)
      .eq("id", data.runId)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (error) throw new Error("Unable to load execution");
    if (!run) throw new Error("Execution unavailable");

    const [eventsRes, toolsRes] = await Promise.all([
      context.supabase
        .from("az_execution_events")
        .select("id,event_type,payload,created_at")
        .eq("run_id", run.id)
        .eq("owner_id", context.userId)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true }),
      context.supabase
        .from("az_tool_calls")
        .select("id,tool_id,status,result,created_at")
        .eq("run_id", run.id)
        .eq("owner_id", context.userId)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true }),
    ]);
    if (eventsRes.error || toolsRes.error) throw new Error("Unable to load execution details");

    const [enriched] = await enrichRuns(context.supabase, context.userId, [run]);
    if (!enriched) throw new Error("Execution unavailable");
    return {
      run: enriched,
      metadata: run.metadata,
      events: eventsRes.data.map((event) => ({
        id: event.id,
        eventType: event.event_type,
        payload: event.payload,
        createdAt: event.created_at,
      })),
      toolCalls: toolsRes.data.map((call) => ({
        id: call.id,
        toolId: call.tool_id,
        status: call.status,
        result: call.result,
        createdAt: call.created_at,
      })),
    };
  });
