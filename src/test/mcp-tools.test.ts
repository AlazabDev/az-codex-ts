import { describe, expect, it } from "vitest";
import { McpInvalidParamsError, MCP_READ_ONLY_TOOL_NAMES } from "@/lib/mcp/protocol";
import { mcpTools } from "@/lib/mcp/tools.server";

describe("MCP tools adapter", () => {
  it("exposes only the read-only integration tools with JSON schemas", async () => {
    const tools = await mcpTools("user-1");
    expect(tools.map((tool) => tool.name)).toEqual([...MCP_READ_ONLY_TOOL_NAMES]);

    const read = tools.find((tool) => tool.name === "github_read");
    expect(read?.inputSchema["type"]).toBe("object");
    const properties = (read?.inputSchema["properties"] ?? {}) as Record<string, unknown>;
    expect(Object.keys(properties)).toEqual(
      expect.arrayContaining(["owner", "repo", "path", "ref"]),
    );
  });

  it("validates tool arguments before calling the integration", async () => {
    const tools = await mcpTools("user-1");
    const read = tools.find((tool) => tool.name === "github_read");
    expect(read).toBeDefined();
    await expect(read!.execute({ owner: "bad owner!", repo: "repo" })).rejects.toBeInstanceOf(
      McpInvalidParamsError,
    );
  });
});
