import { asSchema } from "ai";
import { integrationTools } from "@/lib/ai/integration-tools.server";
import { MCP_READ_ONLY_TOOL_NAMES, McpInvalidParamsError, type McpTool } from "@/lib/mcp/protocol";

type ToolSchema = {
  safeParse: (
    value: unknown,
  ) => { success: true; data: unknown } | { success: false; error: { message?: string } };
};

type AiToolLike = {
  description?: string;
  inputSchema?: ToolSchema;
  execute?: (input: never, options: { toolCallId: string; messages: never[] }) => Promise<unknown>;
};

/** Read-only integration tools exposed through MCP, bound to the calling user. */
export async function mcpTools(userId: string): Promise<McpTool[]> {
  const available = integrationTools(userId) as unknown as Record<string, AiToolLike | undefined>;
  const tools: McpTool[] = [];

  for (const name of MCP_READ_ONLY_TOOL_NAMES) {
    const definition = available[name];
    if (!definition?.inputSchema || !definition.execute) continue;
    const inputSchema = (await asSchema(definition.inputSchema as never)
      .jsonSchema) as unknown as Record<string, unknown>;
    const execute = definition.execute;
    const inputSchemaValidator = definition.inputSchema;

    tools.push({
      name,
      description: definition.description ?? name,
      inputSchema,
      execute: async (args) => {
        const parsed = inputSchemaValidator.safeParse(args);
        if (!parsed.success) {
          throw new McpInvalidParamsError(
            `Invalid arguments for ${name}: ${parsed.error.message ?? "validation failed"}`,
          );
        }
        return execute(parsed.data as never, {
          toolCallId: `mcp-${crypto.randomUUID()}`,
          messages: [],
        });
      },
    });
  }

  return tools;
}
