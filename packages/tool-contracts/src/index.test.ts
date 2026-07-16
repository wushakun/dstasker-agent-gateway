import { describe, expect, expectTypeOf, it } from "vitest";

import {
  AddTaskCommentInputSchema,
  CommentSummarySchema,
  CreateTaskInputSchema,
  GatewayFailureSchema,
  GetWorkContextInputSchema,
  SearchTasksInputSchema,
  TaskSummarySchema,
  WorkContextSchema,
  gatewayEnvelopeSchema,
  gatewaySuccessSchema,
  type GatewayEnvelope,
  type GatewaySuccess,
  type TaskSummary,
} from "./index.js";

const task: TaskSummary = {
  id: "task_123",
  title: "Add a contract test",
  status: "scheduled",
  due_date: "2026-07-16",
  tags: ["codex"],
  updated_at: "2026-07-16T10:22:01Z",
};

describe("Phase 0 tool input schemas", () => {
  it("accepts bounded work-context and search inputs", () => {
    expect(
      GetWorkContextInputSchema.parse({
        date: "2026-07-16",
        include_overdue: true,
        limit: 20,
      }),
    ).toEqual({
      date: "2026-07-16",
      include_overdue: true,
      limit: 20,
    });

    expect(
      SearchTasksInputSchema.parse({
        query: "sync conflict",
        status: "scheduled",
        goal_id: "goal_123",
        limit: 10,
      }),
    ).toMatchObject({ query: "sync conflict", goal_id: "goal_123" });
  });

  it("accepts create-task and add-comment inputs with request IDs", () => {
    expect(
      CreateTaskInputSchema.parse({
        title: "Add regression coverage",
        description: "Cover stale updates.",
        due_date: "2026-07-16T18:00:00+08:00",
        quadrant: "important_not_urgent",
        goal_id: "goal_123",
        tags: ["repo:gateway", "codex"],
        request_id: "thread-1:create-1",
      }),
    ).toMatchObject({ title: "Add regression coverage" });

    expect(
      AddTaskCommentInputSchema.parse({
        task_id: "task_123",
        content: "Tests pass.",
        request_id: "thread-1:comment-1",
      }),
    ).toEqual({
      task_id: "task_123",
      content: "Tests pass.",
      request_id: "thread-1:comment-1",
    });
  });

  it.each([
    [GetWorkContextInputSchema, { date: "16-07-2026" }],
    [GetWorkContextInputSchema, { limit: 101 }],
    [SearchTasksInputSchema, { query: "" }],
    [SearchTasksInputSchema, { query: "ok", limit: 0 }],
    [CreateTaskInputSchema, { title: "missing request id" }],
    [
      CreateTaskInputSchema,
      {
        title: "too many tags",
        tags: Array.from({ length: 21 }, (_, index) => `tag-${index}`),
        request_id: "request-1",
      },
    ],
    [
      AddTaskCommentInputSchema,
      { task_id: "task_1", content: "", request_id: "request-1" },
    ],
  ])("rejects malformed input %#", (schema, input) => {
    expect(schema.safeParse(input).success).toBe(false);
  });

  it("rejects unknown fields instead of expanding the public surface", () => {
    expect(
      CreateTaskInputSchema.safeParse({
        title: "Unexpected authority",
        request_id: "request-1",
        user_id: "user_123",
      }).success,
    ).toBe(false);
  });
});

describe("public output schemas", () => {
  it("parses bounded task, context, and comment summaries", () => {
    expect(TaskSummarySchema.parse(task)).toEqual(task);

    expect(
      WorkContextSchema.parse({
        date: "2026-07-16",
        today: [task],
        overdue: [],
        goals: [{ id: "goal_123", title: "Gateway" }],
      }),
    ).toMatchObject({ date: "2026-07-16", today: [task] });

    expect(
      CommentSummarySchema.parse({
        id: "comment_123",
        task_id: "task_123",
        content: "Tests pass.",
        created_at: "2026-07-16T10:25:00Z",
      }),
    ).toMatchObject({ id: "comment_123", task_id: "task_123" });
  });
});

describe("gateway envelope schemas", () => {
  const envelopeSchema = gatewayEnvelopeSchema(TaskSummarySchema);

  it("parses a typed success envelope", () => {
    const result = envelopeSchema.parse({
      ok: true,
      data: task,
      meta: {
        request_id: "thread-1:create-1",
        server_revision: 421,
        undo_supported: true,
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.title).toBe("Add a contract test");
    }
  });

  it("parses a safe structured failure", () => {
    const failure = {
      ok: false as const,
      error: {
        code: "stale_base_version",
        message: "The task changed; read it again before retrying.",
        retryable: false,
        current: {
          id: "task_123",
          updated_at: "2026-07-16T10:21:48Z",
        },
      },
      meta: { request_id: null },
    };

    expect(GatewayFailureSchema.parse(failure)).toEqual(failure);
    expect(envelopeSchema.parse(failure)).toEqual(failure);
  });

  it("rejects malformed or overly broad errors", () => {
    expect(
      envelopeSchema.safeParse({
        ok: false,
        error: {
          code: "HTTP Error",
          message: "unsafe code format",
          retryable: true,
          response_body: "private upstream content",
        },
      }).success,
    ).toBe(false);
  });

  it("preserves generic result types", () => {
    const successSchema = gatewaySuccessSchema(TaskSummarySchema);
    type ParsedSuccess = ReturnType<typeof successSchema.parse>;

    expectTypeOf<ParsedSuccess>().toEqualTypeOf<GatewaySuccess<TaskSummary>>();
    expectTypeOf<ReturnType<typeof envelopeSchema.parse>>().toEqualTypeOf<
      GatewayEnvelope<TaskSummary>
    >();
  });
});
