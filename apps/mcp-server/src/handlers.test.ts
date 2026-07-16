import { describe, expect, it, vi } from 'vitest';

import { createToolHandlers, type TaskGateway } from './handlers.js';

function fakeGateway(): TaskGateway {
  return {
    getWorkContext: vi.fn(async () => ({
      ok: true as const,
      data: { date: '2026-07-16', today: [], overdue: [], goals: [] },
      meta: { request_id: 'read-1' },
    })),
    searchTasks: vi.fn(async () => ({ ok: true as const, data: [], meta: {} })),
    createTask: vi.fn(async () => ({
      ok: true as const,
      data: { id: 'task-1', title: 'Write tests', status: 'inbox', updated_at: '2026-07-16T00:00:00Z' },
      meta: { request_id: 'write-1' },
    })),
    addTaskComment: vi.fn(async () => ({
      ok: false as const,
      error: { code: 'permission_denied', message: 'Not allowed', retryable: false },
    })),
  };
}

describe('tool handlers', () => {
  it('returns JSON text plus structured success content', async () => {
    const result = await createToolHandlers(fakeGateway()).createTask({
      title: 'Write tests',
      tags: [],
      request_id: 'write-1',
    });

    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({ ok: true, data: { id: 'task-1' } });
    expect(JSON.parse(result.content[0]?.type === 'text' ? result.content[0].text : '')).toMatchObject({
      ok: true,
    });
  });

  it('marks domain failures as tool errors so the model can self-correct', async () => {
    const result = await createToolHandlers(fakeGateway()).addTaskComment({
      task_id: 'task-1',
      content: 'Verified locally',
      request_id: 'comment-1',
    });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      ok: false,
      error: { code: 'permission_denied' },
    });
  });
});
