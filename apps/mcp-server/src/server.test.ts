import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it, vi } from 'vitest';

import type { TaskGateway } from './handlers.js';
import { createDstaskerMcpServer } from './server.js';

function gateway(): TaskGateway {
  return {
    getWorkContext: vi.fn(async () => ({
      ok: true as const,
      data: { date: '2026-07-16', today: [], overdue: [], goals: [] },
    })),
    searchTasks: vi.fn(async () => ({ ok: true as const, data: [] })),
    createTask: vi.fn(async () => ({
      ok: true as const,
      data: {
        id: 'task-1',
        title: 'Ship MCP spike',
        status: 'inbox',
        updated_at: '2026-07-16T00:00:00Z',
      },
    })),
    addTaskComment: vi.fn(async () => ({
      ok: true as const,
      data: {
        id: 'comment-1',
        task_id: 'task-1',
        content: 'Typecheck passed',
        created_at: '2026-07-16T00:00:00Z',
      },
    })),
  };
}

describe('MCP protocol surface', () => {
  it('lists the four bounded tools and invokes one through MCP', async () => {
    const taskGateway = gateway();
    const server = createDstaskerMcpServer(taskGateway);
    const client = new Client({ name: 'gateway-test', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    try {
      const tools = await client.listTools();
      expect(tools.tools.map((tool) => tool.name).sort()).toEqual([
        'add_task_comment',
        'create_task',
        'get_work_context',
        'search_tasks',
      ]);
      expect(tools.tools.find((tool) => tool.name === 'create_task')?.annotations).toMatchObject({
        destructiveHint: false,
        idempotentHint: true,
        readOnlyHint: false,
      });

      const result = await client.callTool({
        name: 'search_tasks',
        arguments: { query: 'MCP', limit: 10 },
      });
      expect(result.isError).not.toBe(true);
      expect(taskGateway.searchTasks).toHaveBeenCalledWith({ query: 'MCP', limit: 10 });
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('rejects malformed write arguments before they reach the HTTP client', async () => {
    const taskGateway = gateway();
    const server = createDstaskerMcpServer(taskGateway);
    const client = new Client({ name: 'gateway-test', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    try {
      const result = await client.callTool({
        name: 'create_task',
        arguments: { title: 'Missing request id' },
      });
      expect(result.isError).toBe(true);
      expect(taskGateway.createTask).not.toHaveBeenCalled();
    } finally {
      await client.close();
      await server.close();
    }
  });
});
