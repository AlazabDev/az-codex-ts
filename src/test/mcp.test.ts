import { describe, expect, it, vi } from "vitest";
import {
  MCP_SERVER_INFO,
  McpInvalidParamsError,
  handleMcpMessage,
  mcpParseError,
  toMcpHttpResponse,
  type McpTool,
} from "@/lib/mcp/protocol";

const echoTool: McpTool = {
  name: "echo",
  description: "Echoes text",
  inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
  execute: (args) => ({ echoed: args["text"] }),
};

const failingTool: McpTool = {
  name: "failing",
  description: "Returns an error payload",
  inputSchema: { type: "object" },
  execute: () => ({ error: "GitHub غير مربوط." }),
};

const throwingTool: McpTool = {
  name: "throwing",
  description: "Throws while executing",
  inputSchema: { type: "object" },
  execute: () => {
    throw new Error("boom");
  },
};

const invalidTool: McpTool = {
  name: "invalid",
  description: "Rejects arguments",
  inputSchema: { type: "object" },
  execute: () => {
    throw new McpInvalidParamsError("bad args");
  },
};

const tools = [echoTool, failingTool, throwingTool, invalidTool];

function request(method: string, params?: unknown, id: string | number = 1) {
  return { jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) };
}

describe("MCP protocol handler", () => {
  it("negotiates initialization and falls back to the latest protocol version", async () => {
    const negotiated = await handleMcpMessage(
      request("initialize", {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
      }),
      { listTools: () => tools },
    );
    expect(negotiated?.result).toMatchObject({
      protocolVersion: "2025-03-26",
      capabilities: { tools: { listChanged: false } },
      serverInfo: MCP_SERVER_INFO,
    });

    const fallback = await handleMcpMessage(
      request("initialize", { protocolVersion: "1999-01-01" }),
      {
        listTools: () => tools,
      },
    );
    expect((fallback?.result as { protocolVersion: string }).protocolVersion).toBe("2025-06-18");
  });

  it("returns no JSON-RPC body for notifications", async () => {
    const response = await handleMcpMessage(
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { listTools: () => tools },
    );
    expect(response).toBeNull();
    const http = toMcpHttpResponse(response, "application/json");
    expect(http.status).toBe(202);
    expect(await http.text()).toBe("");
  });

  it("lists tools with their JSON schemas", async () => {
    const response = await handleMcpMessage(request("tools/list"), { listTools: () => tools });
    const result = response?.result as {
      tools: Array<{ name: string; description: string; inputSchema: unknown }>;
    };
    expect(result.tools.map((tool) => tool.name)).toEqual([
      "echo",
      "failing",
      "throwing",
      "invalid",
    ]);
    expect(result.tools[0]).toMatchObject({
      name: "echo",
      description: "Echoes text",
      inputSchema: echoTool.inputSchema,
    });
  });

  it("executes tools and reports structured results to observers", async () => {
    const onToolCall = vi.fn();
    const response = await handleMcpMessage(
      request("tools/call", {
        name: "echo",
        arguments: { text: "مرحبا" },
        _meta: { threadId: "t-1" },
      }),
      { listTools: () => tools, onToolCall },
    );
    expect(response).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: {
        content: [{ type: "text", text: JSON.stringify({ echoed: "مرحبا" }) }],
        structuredContent: { echoed: "مرحبا" },
      },
    });
    expect(onToolCall).toHaveBeenCalledWith({
      name: "echo",
      args: { text: "مرحبا" },
      ok: true,
      result: { echoed: "مرحبا" },
      meta: { threadId: "t-1" },
    });
  });

  it("reports tool-level failures as isError results", async () => {
    const onToolCall = vi.fn();
    const response = await handleMcpMessage(
      request("tools/call", { name: "failing", arguments: {} }),
      { listTools: () => tools, onToolCall },
    );
    expect(response?.result).toEqual({
      content: [{ type: "text", text: "GitHub غير مربوط." }],
      isError: true,
    });
    expect(onToolCall).toHaveBeenCalledWith({
      name: "failing",
      args: {},
      ok: false,
      result: { error: "GitHub غير مربوط." },
      error: "GitHub غير مربوط.",
    });
  });

  it("turns thrown errors into tool errors and invalid arguments into JSON-RPC errors", async () => {
    const thrown = await handleMcpMessage(
      request("tools/call", { name: "throwing", arguments: {} }),
      { listTools: () => tools },
    );
    expect(thrown?.result).toEqual({
      content: [{ type: "text", text: "boom" }],
      isError: true,
    });

    const invalid = await handleMcpMessage(
      request("tools/call", { name: "invalid", arguments: {} }),
      { listTools: () => tools },
    );
    expect(invalid?.error).toEqual({ code: -32602, message: "bad args" });

    const unknown = await handleMcpMessage(
      request("tools/call", { name: "missing", arguments: {} }),
      { listTools: () => tools },
    );
    expect(unknown?.error).toEqual({ code: -32602, message: "Unknown tool: missing" });

    const badArgs = await handleMcpMessage(
      request("tools/call", { name: "echo", arguments: "text" }),
      { listTools: () => tools },
    );
    expect(badArgs?.error?.code).toBe(-32602);
  });

  it("keeps responses working when the observer fails", async () => {
    const response = await handleMcpMessage(
      request("tools/call", { name: "echo", arguments: { text: "x" } }),
      {
        listTools: () => tools,
        onToolCall: () => {
          throw new Error("log failed");
        },
      },
    );
    expect(response?.result).toMatchObject({ structuredContent: { echoed: "x" } });
  });

  it("rejects malformed messages, batches, and unknown methods", async () => {
    expect(
      (await handleMcpMessage({ jsonrpc: "2.0" }, { listTools: () => tools }))?.error?.code,
    ).toBe(-32600);
    expect(
      (await handleMcpMessage([request("ping")], { listTools: () => tools }))?.error?.code,
    ).toBe(-32600);
    expect(
      (await handleMcpMessage(request("resources/list"), { listTools: () => tools }))?.error?.code,
    ).toBe(-32601);
    expect(mcpParseError()).toEqual({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error" },
    });
  });

  it("renders JSON or SSE transports based on Accept", async () => {
    const response = await handleMcpMessage(request("ping"), { listTools: () => tools });

    const json = toMcpHttpResponse(response, "application/json");
    expect(json.headers.get("content-type")).toBe("application/json");
    expect(await json.json()).toEqual({ jsonrpc: "2.0", id: 1, result: {} });

    const sse = toMcpHttpResponse(response, "text/event-stream");
    expect(sse.headers.get("content-type")).toBe("text/event-stream");
    expect(await sse.text()).toBe(`event: message\ndata: ${JSON.stringify(response)}\n\n`);

    const both = toMcpHttpResponse(response, "application/json, text/event-stream");
    expect(both.headers.get("content-type")).toBe("application/json");
  });
});
