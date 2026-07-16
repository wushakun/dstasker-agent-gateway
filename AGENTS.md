# AGENTS.md

## Scope

This is a public integration repository. Build provider-neutral MCP and agent adapters for 达事清单 without importing or reproducing the private application implementation.

## Hard security boundary

- Never copy application source, internal prompts, business-service code, ORM/database models, deployment configuration, production logs, or private test fixtures from another repository.
- Never add a git submodule, vendored archive, generated source bundle, or filesystem link to the private application repository.
- Use only public HTTP contracts and synthetic fixtures created specifically for this repository.
- Never commit tokens, cookies, API keys, `.env` files, user task content, production responses, local absolute paths, or screenshots containing private data.
- Tool responses and logs must redact authorization headers and private content by default.
- External models receive the minimum data needed for the active tool call. Do not provide bulk exports or unrelated tasks.

## Architecture

- `packages/tool-contracts`: provider-neutral input/output schemas and public types.
- `packages/dstasker-client`: authenticated HTTP client; no domain/business logic.
- `apps/mcp-server`: MCP registration and transport; depends on the two packages above.
- Domain rules stay on the 达事清单 server. Do not reimplement them in this repository.

## Engineering

- Node.js 20+, pnpm workspaces, TypeScript strict mode, ESM.
- Prefer small explicit tool surfaces over generic command execution.
- Every write requires a caller-provided stable request/idempotency key.
- No delete, purge, arbitrary command, shell, SQL, or filesystem tool in Phase 0.
- Add tests for success, structured errors, retries, redaction, and malformed input.
- Run `pnpm check` before handoff.

## Collaboration

- Agents own only the paths assigned to them. Avoid root configuration files unless the coordinator asks.
- Do not commit or push unless the user explicitly asks.
