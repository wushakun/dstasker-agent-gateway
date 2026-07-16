# Architecture

## Boundary

`dstasker-agent-gateway` translates public agent tool calls into a narrow, authenticated 达事清单 Integration API. It is not a second backend and does not own domain rules or persistent business data.

```mermaid
flowchart LR
  Codex["Codex client"] -->|"MCP over STDIO"| Server["MCP server"]
  Server --> Contracts["Public tool contracts"]
  Server --> Client["Authenticated HTTP client"]
  Client -->|"Stable Integration API"| API["达事清单 server"]
```

## Phase 0 packages

- `packages/tool-contracts`: bounded Zod schemas and public response types.
- `packages/dstasker-client`: HTTP transport, timeout, authentication headers, and safe error mapping.
- `apps/mcp-server`: server instructions, four tool registrations, and STDIO transport.

The packages deliberately contain no task scheduling rules, authorization decisions, moderation policy, database mapping, or AI prompt logic. Those remain server-side.

## Tool safety

- Read calls return bounded results.
- Writes require a stable `request_id`, forwarded as an idempotency key.
- Phase 0 has no update, delete, purge, arbitrary command, shell, SQL, or filesystem tool.
- Tool errors are structured and safe for a model to read; raw response bodies are not returned.
