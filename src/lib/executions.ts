import type { Json } from "@/integrations/supabase/types";

export type ExecutionStatus = "running" | "completed" | "failed" | "cancelled";

export type ExecutionRun = {
  id: string;
  thread_id: string;
  thread_title: string | null;
  provider: string;
  model_id: string | null;
  agent_id: string | null;
  agent_name: string | null;
  status: string;
  error_message: string | null;
  started_at: string;
  finished_at: string | null;
  tool_call_count: number;
  failed_tool_call_count: number;
};

export type ExecutionSummary = {
  total: number;
  completed: number;
  failed: number;
  running: number;
  toolCalls: number;
};

export type ExecutionRunList = {
  runs: ExecutionRun[];
  total: number;
  providers: string[];
  summary: ExecutionSummary;
};

export type ExecutionEvent = {
  id: number;
  eventType: string;
  payload: Json;
  createdAt: string;
};

export type ExecutionToolCall = {
  id: string;
  toolId: string;
  status: string;
  result: Json | null;
  createdAt: string;
};

export type ExecutionRunDetail = {
  run: ExecutionRun;
  metadata: Json;
  events: ExecutionEvent[];
  toolCalls: ExecutionToolCall[];
};

const STATUS_LABELS: Record<ExecutionStatus, string> = {
  running: "قيد التشغيل",
  completed: "نجحت",
  failed: "فشلت",
  cancelled: "أُلغيت",
};

const STATUS_TEXT: Record<ExecutionStatus, string> = {
  running: "text-chart-2",
  completed: "text-brand-text",
  failed: "text-destructive",
  cancelled: "text-muted-foreground",
};

const STATUS_DOT: Record<ExecutionStatus, string> = {
  running: "bg-chart-2",
  completed: "bg-primary",
  failed: "bg-destructive",
  cancelled: "bg-muted-foreground",
};

const EVENT_LABELS: Record<string, string> = {
  run_started: "بدء التشغيل",
  run_finished: "انتهاء التشغيل",
  run_failed: "فشل التشغيل",
};

function isExecutionStatus(status: string): status is ExecutionStatus {
  return status in STATUS_LABELS;
}

export function executionStatusLabel(status: string): string {
  return isExecutionStatus(status) ? STATUS_LABELS[status] : status;
}

export function executionStatusTone(status: string): string {
  return isExecutionStatus(status) ? STATUS_TEXT[status] : "text-muted-foreground";
}

export function executionStatusDot(status: string): string {
  return isExecutionStatus(status) ? STATUS_DOT[status] : "bg-muted-foreground";
}

export function executionEventLabel(eventType: string): string {
  return EVENT_LABELS[eventType] ?? eventType;
}

export function executionDurationMs(startedAt: string, finishedAt: string | null): number | null {
  if (!finishedAt) return null;
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

export function formatExecutionDuration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return "أقل من ثانية";
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds} ث`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return `${minutes} د ${seconds} ث`;
  const hours = Math.floor(minutes / 60);
  return `${hours} س ${minutes % 60} د`;
}

export function formatExecutionTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ar", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function formatExecutionPayload(value: unknown, limit = 900): string {
  let text: string;
  if (typeof value === "string") {
    text = value;
  } else {
    try {
      text = JSON.stringify(value ?? null, null, 2) ?? "null";
    } catch {
      text = String(value);
    }
  }
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

export function isEmptyPayload(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "object" && !Array.isArray(value)) return Object.keys(value).length === 0;
  return false;
}

export type ToolCallPayload = {
  ok?: boolean | undefined;
  preview?: string | undefined;
  truncated?: boolean | undefined;
  inputPreview?: string | undefined;
};

export function readToolCallPayload(result: Json | null | undefined): ToolCallPayload {
  if (!result || typeof result !== "object" || Array.isArray(result)) return {};
  const record = result as Record<string, unknown>;
  return {
    ok: typeof record["ok"] === "boolean" ? record["ok"] : undefined,
    preview: typeof record["preview"] === "string" ? record["preview"] : undefined,
    truncated: typeof record["truncated"] === "boolean" ? record["truncated"] : undefined,
    inputPreview: typeof record["inputPreview"] === "string" ? record["inputPreview"] : undefined,
  };
}
