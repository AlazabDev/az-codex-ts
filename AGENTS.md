<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Chat streams via `src/routes/api/chat.ts` (server route, verifies bearer token, saves UIMessages to `messages` keyed by thread + sdk_id) — keeps model calls and keys server-side.
- Chat execution runs, events, and tool calls are recorded best-effort in `az_execution_runs`, `az_execution_events`, and `az_tool_calls` via `src/lib/ai/execution-log.server.ts`; tracking failures never block the reply.
- Agent executions are read on the authenticated `/executions` page through `src/lib/executions.functions.ts`, which filters runs, events, and tool calls by `owner_id` from the verified session.
- The authenticated MCP endpoint lives at `/api/mcp` (POST JSON-RPC with a Supabase bearer token). It exposes only the read-only integration tools listed in `src/lib/mcp/protocol.ts` and logs calls when `params._meta.threadId` or the `x-thread-id` header names a thread owned by the caller.
- Gateway health checks run server-side in `/api/gateway-health` for origins in `GATEWAY_HEALTH_ALLOWED_ORIGINS` (default `https://codex.alazab.com`), so the browser is not blocked by gateway CORS.
- DeepSeek Chat (`deepseek/deepseek-chat`) routes through the OpenAI-compatible DeepSeek endpoint and requires `DEEPSEEK_API_KEY`; missing keys fail explicitly with 503.
- Threads are read/written from the browser client under RLS (`src/lib/threads.ts`); thread pages live at `/chat/$threadId` under `_authenticated`.
- Settings live on an authenticated sibling route; non-privileged agent preferences are stored in auth user metadata and validated on the server so chat consistently applies them.
- Theme preferences use a root provider and browser storage with semantic light/dark tokens so every page shares the chosen appearance.
- Agent connection checks use an authenticated server function against the existing model; credentials never reach the browser.
- Curated Git/Frappe reference context is injected into chat independently of user preferences; it distinguishes knowledge from live service access.
- GitHub browsing uses authenticated server functions and encrypted per-user connector keys; the labeled example is isolated from live data.
- Frappe setup stores only validated nonsecret display preferences in user metadata; real connection credentials and live reads remain disabled until authorized.
- Chat uses the Microsoft Foundry agent (Entra client-credentials, `src/lib/ai/foundry.server.ts`) when Azure secrets exist, falling back to the AI Gateway — keeps one chat route for both.
- Frappe bench tools (`src/lib/ai/bench-tools.server.ts`) run only when the app is self-hosted with BENCH_TOOLS_ENABLED=1; paths are confined to the bench and irreversible commands stay blocked.
- Database access goes straight through the Supabase client and migrations; no ORM layer.
- Document productivity tools live at `/documents` (`src/components/documents/`). `POST /api/documents` authenticates the bearer token, streams Markdown from DeepSeek (when `DEEPSEEK_API_KEY` is set) or the AI Gateway fallback, and saves each run under `chat-attachments/<userId>/documents/` as `<id>.json` + `<id>.meta.json` using server-side service-role writes for the verified owner. `/api/documents/extract` extracts PDF/DOCX text for signed-in users, and history server functions only read/delete the caller's own prefix.
- Document model credentials stay server-side (`DEEPSEEK_API_KEY`, then `AI_GATEWAY_API_KEY`/`VERCEL_OIDC_TOKEN`); `vite.config.ts` copies those keys into the dev Node process without exposing them to the client bundle.
