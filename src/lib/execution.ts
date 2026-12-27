import type { UIMessage } from "ai";

export type ExecutionToolCall = {
  toolCallId: string;
  toolName: string;
  status: "succeeded" | "failed";
  input: unknown;
  result: unknown;
};

export function providerForModel(model: string): string {
  if (model === "foundry") return "foundry";
  const slash = model.indexOf("/");
  if (slash === -1) return "unknown";
  const prefix = model.slice(0, slash);
  return prefix === "google" ? "gemini" : prefix;
}

type MessagePart = {
  type?: unknown;
  toolCallId?: unknown;
  toolName?: unknown;
  state?: unknown;
  input?: unknown;
  output?: unknown;
  errorText?: unknown;
};

function partsOf(message: UIMessage): MessagePart[] {
  return Array.isArray(message.parts) ? (message.parts as unknown as MessagePart[]) : [];
}

function isToolPart(part: MessagePart): boolean {
  return (
    typeof part.type === "string" && (part.type === "dynamic-tool" || part.type.startsWith("tool-"))
  );
}

function toolNameOf(part: MessagePart): string {
  if (typeof part.toolName === "string" && part.toolName) return part.toolName;
  return typeof part.type === "string" ? part.type.replace(/^tool-/, "") : "";
}

/** Returns tool call ids already present before the current turn. */
export function knownToolCallIds(messages: UIMessage[]): Set<string> {
  const ids = new Set<string>();
  for (const message of messages) {
    for (const part of partsOf(message)) {
      if (typeof part.toolCallId === "string" && part.toolCallId) ids.add(part.toolCallId);
    }
  }
  return ids;
}

/** Completed tool calls produced during the current turn, excluding earlier history. */
export function collectNewToolCalls(
  previous: UIMessage[],
  current: UIMessage[],
): ExecutionToolCall[] {
  const seen = knownToolCallIds(previous);
  const calls: ExecutionToolCall[] = [];
  for (const message of current) {
    for (const part of partsOf(message)) {
      if (!isToolPart(part)) continue;
      if (typeof part.toolCallId !== "string" || !part.toolCallId) continue;
      if (seen.has(part.toolCallId)) continue;
      seen.add(part.toolCallId);
      const toolName = toolNameOf(part);
      const base = { toolCallId: part.toolCallId, toolName, input: part.input ?? {} };
      if (part.state === "output-available") {
        calls.push({ ...base, status: "succeeded", result: part.output ?? null });
      } else if (part.state === "output-error") {
        calls.push({
          ...base,
          status: "failed",
          result: {
            error: typeof part.errorText === "string" ? part.errorText : "Tool execution failed",
          },
        });
      }
    }
  }
  return calls;
}

/** Produce a JSON-safe, bounded preview for execution tables. */
export function summarizeResult(
  value: unknown,
  limit = 4000,
): { preview: string; truncated: boolean } {
  let text: string;
  try {
    text = typeof value === "string" ? value : JSON.stringify(value ?? null);
  } catch {
    text = String(value);
  }
  if (typeof text !== "string") text = "null";
  if (text.length <= limit) return { preview: text, truncated: false };
  return { preview: text.slice(0, limit), truncated: true };
}
