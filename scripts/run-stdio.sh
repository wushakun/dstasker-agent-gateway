#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
env_file="${DSTASKER_ENV_FILE:-$repo_root/.env}"
entrypoint="$repo_root/apps/mcp-server/dist/index.js"

if [[ ! -f "$env_file" ]]; then
  echo "dstasker-mcp: missing environment file; copy .env.example to .env" >&2
  exit 1
fi

if [[ ! -f "$entrypoint" ]]; then
  echo "dstasker-mcp: build output missing; run pnpm build" >&2
  exit 1
fi

exec node --env-file="$env_file" "$entrypoint"
