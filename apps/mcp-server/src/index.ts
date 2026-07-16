#!/usr/bin/env node

import { DstaskerClient } from '@dstasker/client';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { loadConfig } from './config.js';
import { createDstaskerMcpServer } from './server.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const client = new DstaskerClient({
    baseUrl: config.apiBaseUrl,
    accessToken: config.accessToken,
    clientId: config.clientId,
    timeoutMs: config.timeoutMs,
  });
  const server = createDstaskerMcpServer(client);
  const transport = new StdioServerTransport();

  process.on('SIGINT', () => {
    void server.close().finally(() => process.exit(0));
  });
  process.on('SIGTERM', () => {
    void server.close().finally(() => process.exit(0));
  });

  await server.connect(transport);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unknown startup error';
  process.stderr.write(`dstasker-mcp failed to start: ${message}\n`);
  process.exitCode = 1;
});
