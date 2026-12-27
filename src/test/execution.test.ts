import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import { collectNewToolCalls, providerForModel, summarizeResult } from "@/lib/execution";

function message(id: string, parts: unknown[]): UIMessage {
  return { id, role: "assistant", parts } as unknown as UIMessage;
}

describe("execution tracking helpers", () => {
  it("maps model identifiers to execution providers", () => {
    expect(providerForModel("foundry")).toBe("foundry");
    expect(providerForModel("openai/gpt-6-astra")).toBe("openai");
    expect(providerForModel("google/gemini-2.5-flash")).toBe("gemini");
    expect(providerForModel("deepseek/deepseek-chat")).toBe("deepseek");
    expect(providerForModel("ollama/llama3.2")).toBe("ollama");
    expect(providerForModel("unknown-model")).toBe("unknown");
  });

  it("collects only completed tool calls from the current turn", () => {
    const previous = [
      message("m1", [
        {
          type: "tool-github_read",
          toolCallId: "t1",
          state: "output-available",
          input: { owner: "old" },
          output: { files: [] },
        },
      ]),
    ];
    const current = [
      ...previous,
      message("m2", [
        { type: "text", text: "done" },
        {
          type: "tool-github_read",
          toolCallId: "t2",
          state: "output-available",
          input: { owner: "x" },
          output: { files: ["a"] },
        },
        {
          type: "dynamic-tool",
          toolName: "frappe_list",
          toolCallId: "t3",
          state: "output-error",
          input: { doctype: "Project" },
          errorText: "boom",
        },
        { type: "tool-web_search", toolCallId: "t4", state: "input-available", input: {} },
      ]),
    ];

    expect(collectNewToolCalls(previous, current)).toEqual([
      {
        toolCallId: "t2",
        toolName: "github_read",
        status: "succeeded",
        input: { owner: "x" },
        result: { files: ["a"] },
      },
      {
        toolCallId: "t3",
        toolName: "frappe_list",
        status: "failed",
        input: { doctype: "Project" },
        result: { error: "boom" },
      },
    ]);
  });

  it("bounds stored result previews", () => {
    expect(summarizeResult({ ok: true })).toEqual({ preview: '{"ok":true}', truncated: false });
    const big = summarizeResult("x".repeat(50), 10);
    expect(big).toEqual({ preview: "xxxxxxxxxx", truncated: true });
  });
});
