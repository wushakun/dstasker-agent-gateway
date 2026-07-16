import type { DstaskerClient } from '@dstasker/client';
import type {
  AddTaskCommentInput,
  CommentSummary,
  CreateTaskInput,
  GatewayEnvelope,
  GetWorkContextInput,
  SearchTasksInput,
  TaskSummary,
  WorkContext,
} from '@dstasker/tool-contracts';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

export type TaskGateway = Pick<
  DstaskerClient,
  'getWorkContext' | 'searchTasks' | 'createTask' | 'addTaskComment'
>;

function serializeEnvelope<T>(envelope: GatewayEnvelope<T>): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(envelope) }],
    structuredContent: envelope as unknown as Record<string, unknown>,
    ...(!envelope.ok ? { isError: true } : {}),
  };
}

export function createToolHandlers(gateway: TaskGateway) {
  return {
    async getWorkContext(input: GetWorkContextInput): Promise<CallToolResult> {
      const result: GatewayEnvelope<WorkContext> = await gateway.getWorkContext(input);
      return serializeEnvelope(result);
    },

    async searchTasks(input: SearchTasksInput): Promise<CallToolResult> {
      const result: GatewayEnvelope<TaskSummary[]> = await gateway.searchTasks(input);
      return serializeEnvelope(result);
    },

    async createTask(input: CreateTaskInput): Promise<CallToolResult> {
      const result: GatewayEnvelope<TaskSummary> = await gateway.createTask(input);
      return serializeEnvelope(result);
    },

    async addTaskComment(input: AddTaskCommentInput): Promise<CallToolResult> {
      const result: GatewayEnvelope<CommentSummary> = await gateway.addTaskComment(input);
      return serializeEnvelope(result);
    },
  };
}
