import { describe, expect, it } from "vitest";
import {
  executionDurationMs,
  executionEventLabel,
  executionStatusDot,
  executionStatusLabel,
  formatExecutionDuration,
  formatExecutionPayload,
  isEmptyPayload,
  readToolCallPayload,
} from "@/lib/executions";
import { listExecutionsSchema } from "@/lib/backend-contract";

describe("execution page helpers", () => {
  it("labels known execution statuses and falls back for unknown values", () => {
    expect(executionStatusLabel("succeeded")).toBe("نجحت");
    expect(executionStatusLabel("failed")).toBe("فشلت");
    expect(executionStatusLabel("running")).toBe("قيد التشغيل");
    expect(executionStatusLabel("cancelled")).toBe("أُلغيت");
    expect(executionStatusLabel("queued")).toBe("queued");
    expect(executionStatusDot("succeeded")).toBe("bg-primary");
    expect(executionStatusDot("unknown")).toBe("bg-muted-foreground");
    expect(executionEventLabel("run_failed")).toBe("فشل التشغيل");
    expect(executionEventLabel("custom_event")).toBe("custom_event");
  });

  it("computes and formats run durations", () => {
    expect(executionDurationMs("2026-01-01T10:00:00.000Z", null)).toBeNull();
    expect(executionDurationMs("2026-01-01T10:00:00.000Z", "2026-01-01T10:00:02.400Z")).toBe(2400);
    expect(executionDurationMs("2026-01-01T10:00:05.000Z", "2026-01-01T10:00:00.000Z")).toBeNull();
    expect(formatExecutionDuration(null)).toBe("—");
    expect(formatExecutionDuration(400)).toBe("أقل من ثانية");
    expect(formatExecutionDuration(4200)).toBe("4 ث");
    expect(formatExecutionDuration(125000)).toBe("2 د 5 ث");
    expect(formatExecutionDuration(3900000)).toBe("1 س 5 د");
  });

  it("previews payloads safely and reads tool call results", () => {
    expect(formatExecutionPayload({ ok: true })).toBe('{\n  "ok": true\n}');
    expect(formatExecutionPayload("x".repeat(20), 5)).toBe("xxxxx…");
    expect(isEmptyPayload({})).toBe(true);
    expect(isEmptyPayload({ a: 1 })).toBe(false);
    expect(
      readToolCallPayload({ ok: true, preview: "done", truncated: false, inputPreview: "{}" }),
    ).toEqual({
      ok: true,
      preview: "done",
      truncated: false,
      inputPreview: "{}",
    });
    expect(readToolCallPayload(null)).toEqual({});
  });

  it("validates execution listing input", () => {
    expect(listExecutionsSchema.parse({})).toEqual({ offset: 0, limit: 15 });
    expect(listExecutionsSchema.parse({ status: "failed", provider: "mcp" })).toEqual({
      offset: 0,
      limit: 15,
      status: "failed",
      provider: "mcp",
    });
    expect(() => listExecutionsSchema.parse({ status: "paused" })).toThrow();
    expect(() => listExecutionsSchema.parse({ limit: 500 })).toThrow();
  });
});
