# Security policy

## Public repository boundary

This repository contains only an integration gateway and synthetic fixtures. It must not contain 达事清单 application source code, internal prompts, database models, deployment configuration, production payloads, or user data.

Report a suspected credential or private-source exposure privately to the repository owner. Do not open a public issue containing the exposed material.

## Credential handling

- Keep local credentials in an ignored `.env` file or the host's secret manager.
- Use short-lived, least-privilege credentials for development.
- Never print authorization headers or raw API responses in errors.
- Revoke a credential immediately if it may have been committed, logged, or shared.

## Supported surface

Phase 0 supports local STDIO MCP only. Remote transports, OAuth, destructive tools, arbitrary commands, shell execution, SQL, and filesystem access are out of scope.
