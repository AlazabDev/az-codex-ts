import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: "token-1" } } }),
    },
  },
}));

import { GatewayHealthCard } from "@/components/GatewayHealthCard";
import { McpInfoCard } from "@/components/McpInfoCard";
import { MCP_READ_ONLY_TOOL_NAMES } from "@/lib/mcp/protocol";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("gateway health settings card", () => {
  it("checks the server probe endpoint and renders each result", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({
        url: "https://codex.alazab.com",
        checks: [
          { path: "healthz", status: 200, ok: true, detail: "ok" },
          { path: "readyz", status: 503, ok: false, detail: "starting" },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<GatewayHealthCard />);
    fireEvent.click(screen.getByRole("button", { name: "فحص الحالة" }));

    expect(await screen.findByText(/starting/)).toBeVisible();
    expect(screen.getByText(/200/)).toBeVisible();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/gateway-health",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: "Bearer token-1" }),
      }),
    );
  });

  it("shows the server error for an unapproved gateway origin", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ error: "هذا النطاق غير مسموح لفحص الحالة من الخادم." }, { status: 403 }),
      ),
    );

    render(<GatewayHealthCard />);
    fireEvent.click(screen.getByRole("button", { name: "فحص الحالة" }));

    expect(await screen.findByText("هذا النطاق غير مسموح لفحص الحالة من الخادم.")).toBeVisible();
  });
});

describe("MCP info card", () => {
  it("shows the current endpoint and exposed read-only tools", () => {
    render(<McpInfoCard />);
    expect(screen.getByText(`${window.location.origin}/api/mcp`)).toBeVisible();
    for (const name of MCP_READ_ONLY_TOOL_NAMES) {
      expect(screen.getByText(name)).toBeVisible();
    }
  });
});
