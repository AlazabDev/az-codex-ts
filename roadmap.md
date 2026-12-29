# Current review
- [ ] Finish selected security items after confirming attachment access duration, upload types, Frappe users, and catalog path scope.
- [ ] Enable leaked-password protection for Supabase Auth manually, then rerun the security scan.
- [ ] Expand multi-agent settings with Foundry targets and per-agent connection checks.
- [ ] Run regression tests and verify available public flows; report live-service blockers.

# Settings
- [x] Add account, appearance, and agent settings page.
- [x] Wire saved agent preferences and real connection check.
- [x] Verify authenticated settings, persistence, and theme changes.

# Integrations and conversation tools
- [ ] Expand grounded Git/Frappe knowledge and explain Frappe connection setup.
- [ ] Repair preview errors and display GitHub with a clearly labeled Alazab example.
- [ ] Connect per-user GitHub and add repository, file, and commit browsing.
- [ ] Add authenticated read-only Frappe/ERPNext browsing (waiting for site connection).
- [ ] Add Arabic conversation summaries and action items through AI Gateway.
- [ ] Add private conversation attachment upload and download.
- [ ] Verify authenticated flows and report connection blockers.

# MCP and execution observability
- [x] Record chat runs, events, and tool calls in `az_execution_runs`, `az_execution_events`, and `az_tool_calls`.
- [x] Add an authenticated read-only MCP endpoint (`/api/mcp`) for GitHub, Frappe, and web search tools.
- [x] Add the DeepSeek Chat model option and a server-side gateway health probe (`/api/gateway-health`).
- [x] Add the authenticated `/executions` page listing runs, tool calls, and events with status/provider filters.
- [ ] Link agent profiles, provider connections, and models to their `az_` tables.
- [ ] Add per-agent connection checks for Foundry targets and provider keys.
