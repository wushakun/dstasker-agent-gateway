# dstasker-agent-gateway

Public, provider-neutral agent gateway for [达事清单](https://www.dstasker.cn).

The first milestone exposes a small, safe task workflow to Codex over the Model Context Protocol (MCP):

- read a focused work context;
- search tasks;
- create a task with an idempotency key;
- append a progress comment.

This repository is an integration boundary. It does **not** contain the 达事清单 application source code, internal prompts, database models, or business rules.

## Status

Phase 0 contract spike. The initial transport is local STDIO MCP. Remote Streamable HTTP and OAuth are intentionally deferred until the tool contract is stable.

## Requirements

- Node.js 22.13+
- pnpm 11+

## Development

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

Copy `.env.example` to a local `.env` only for manual testing. Never commit credentials.

## Connect Codex locally

Build the server and create a local environment file:

```bash
pnpm build
cp .env.example .env
# Edit .env and add a short-lived development access token.
```

Register the STDIO server from the repository root. Using the launcher keeps the token out of Codex configuration:

```bash
codex mcp add dstasker -- "$PWD/scripts/run-stdio.sh"
```

Restart the Codex client after changing MCP configuration. The server exposes exactly four Phase 0 tools: `get_work_context`, `search_tasks`, `create_task`, and `add_task_comment`.

The corresponding `/api/v1/integrations/agent` endpoints must be enabled on the configured 达事清单 environment. Phase 0 uses an ordinary short-lived user access token; dedicated integration credentials and OAuth are later milestones.

## Public boundary

The gateway talks only to documented, authenticated HTTP APIs. Domain authorization, idempotency, optimistic concurrency, moderation, and data persistence remain server responsibilities.

Run the repository guard before publishing changes:

```bash
pnpm check:public-boundary
```

## License

No license has been granted yet. All rights reserved unless a license file is added later.
