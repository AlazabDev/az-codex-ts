import { Plug } from "lucide-react";
import { MCP_READ_ONLY_TOOL_NAMES } from "@/lib/mcp/protocol";

export function McpInfoCard() {
  const endpoint = typeof window !== "undefined" ? `${window.location.origin}/api/mcp` : "/api/mcp";

  return (
    <section aria-labelledby="mcp-heading" className="mt-10 border-t border-border pt-7">
      <h2 id="mcp-heading" className="flex items-center gap-2 text-xl font-semibold">
        <Plug className="size-5" />
        خادم MCP
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        نقطة نهاية MCP (JSON-RPC عبر HTTP) لأدوات القراءة فقط، وتتطلب ترويسة{" "}
        <code dir="ltr">Authorization: Bearer &lt;access_token&gt;</code> لحسابك.
      </p>
      <p
        dir="ltr"
        className="mt-4 break-all rounded-md border border-border bg-muted px-3 py-2 font-mono text-sm"
      >
        {endpoint}
      </p>
      <p className="mt-3 text-sm text-muted-foreground">الأدوات المتاحة:</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {MCP_READ_ONLY_TOOL_NAMES.map((name) => (
          <li
            key={name}
            dir="ltr"
            className="rounded-full border border-border px-3 py-1 font-mono text-xs"
          >
            {name}
          </li>
        ))}
      </ul>
    </section>
  );
}
