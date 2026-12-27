import { afterEach, describe, expect, it, vi } from "vitest";
import { probeGateway } from "@/lib/gateway-health.server";

afterEach(() => vi.unstubAllGlobals());

describe("server-side gateway probing", () => {
  it("checks healthz and readyz and reports each status", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      return url.endsWith("/healthz")
        ? new Response("ok", { status: 200 })
        : new Response("starting", { status: 503 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await probeGateway("https://codex.alazab.com/");
    expect(result).toEqual({
      url: "https://codex.alazab.com",
      checks: [
        { path: "healthz", status: 200, ok: true, detail: "ok" },
        { path: "readyz", status: 503, ok: false, detail: "starting" },
      ],
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: "GET", redirect: "manual" });
  });

  it("treats redirects as failures instead of following them", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      return url.endsWith("/healthz")
        ? new Response(null, { status: 302, headers: { Location: "http://169.254.169.254/" } })
        : new Response("ready", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await probeGateway("https://codex.alazab.com");
    expect(result.checks).toEqual([
      { path: "healthz", status: 302, ok: false, detail: "Unexpected redirect." },
      { path: "readyz", status: 200, ok: true, detail: "ready" },
    ]);
  });
});
