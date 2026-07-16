import { z } from "zod";

const entityIdSchema = z.string().trim().min(1).max(128);
const requestIdSchema = z.string().trim().min(1).max(128);
const taskTitleSchema = z.string().trim().min(1).max(500);
const statusSchema = z.string().trim().min(1).max(64);
const quadrantSchema = z.string().trim().min(1).max(64);
const tagSchema = z.string().trim().min(1).max(100);
const isoDateTimeSchema = z.iso.datetime({ offset: true });
const dueDateSchema = z.union([z.iso.date(), isoDateTimeSchema]);

/** Input for the read-only `get_work_context` tool. */
export const GetWorkContextInputSchema = z
  .object({
    date: z.iso.date().optional(),
    include_overdue: z.boolean().optional(),
    limit: z.number().int().min(1).max(50).optional(),
  })
  .strict();

export type GetWorkContextInput = z.infer<typeof GetWorkContextInputSchema>;

/** Input for the read-only `search_tasks` tool. */
export const SearchTasksInputSchema = z
  .object({
    query: z.string().trim().min(1).max(500),
    status: statusSchema.optional(),
    goal_id: entityIdSchema.optional(),
    limit: z.number().int().min(1).max(100).optional(),
  })
  .strict();

export type SearchTasksInput = z.infer<typeof SearchTasksInputSchema>;

/** Input for the idempotent `create_task` tool. */
export const CreateTaskInputSchema = z
  .object({
    title: taskTitleSchema,
    description: z.string().max(10_000).optional(),
    due_date: dueDateSchema.optional(),
    quadrant: quadrantSchema.optional(),
    goal_id: entityIdSchema.optional(),
    tags: z.array(tagSchema).max(20).optional(),
    request_id: requestIdSchema,
  })
  .strict();

export type CreateTaskInput = z.infer<typeof CreateTaskInputSchema>;

/** Input for the idempotent `add_task_comment` tool. */
export const AddTaskCommentInputSchema = z
  .object({
    task_id: entityIdSchema,
    content: z.string().trim().min(1).max(4_000),
    request_id: requestIdSchema,
  })
  .strict();

export type AddTaskCommentInput = z.infer<typeof AddTaskCommentInputSchema>;

/** A deliberately compact task representation exposed to agents. */
export const TaskSummarySchema = z
  .object({
    id: entityIdSchema,
    title: taskTitleSchema,
    status: statusSchema,
    description: z.string().max(2_000).nullable().optional(),
    due_date: dueDateSchema.nullable().optional(),
    quadrant: quadrantSchema.nullable().optional(),
    goal_id: entityIdSchema.nullable().optional(),
    tags: z.array(tagSchema).max(20).optional(),
    updated_at: isoDateTimeSchema,
  })
  .strict();

export type TaskSummary = z.infer<typeof TaskSummarySchema>;

/** Bounded search output; agents cannot request an unbounded task export. */
export const TaskSearchResultSchema = z.array(TaskSummarySchema).max(100);

export type TaskSearchResult = z.infer<typeof TaskSearchResultSchema>;

/** Minimal goal data needed to select or understand task context. */
export const GoalSummarySchema = z
  .object({
    id: entityIdSchema,
    title: z.string().trim().min(1).max(500),
  })
  .strict();

export type GoalSummary = z.infer<typeof GoalSummarySchema>;

/** Bounded work context; it is never a bulk task export. */
export const WorkContextSchema = z
  .object({
    date: z.iso.date(),
    today: z.array(TaskSummarySchema).max(50),
    overdue: z.array(TaskSummarySchema).max(50),
    goals: z.array(GoalSummarySchema).max(50),
  })
  .strict();

export type WorkContext = z.infer<typeof WorkContextSchema>;

/** The public result of appending a comment to a task. */
export const CommentSummarySchema = z
  .object({
    id: entityIdSchema,
    task_id: entityIdSchema,
    content: z.string().max(4_000),
    created_at: isoDateTimeSchema,
  })
  .strict();

export type CommentSummary = z.infer<typeof CommentSummarySchema>;

export const GatewayMetaSchema = z
  .object({
    request_id: requestIdSchema.nullable().optional(),
    server_revision: z.number().int().nonnegative().optional(),
    undo_supported: z.boolean().optional(),
  })
  .strict();

export type GatewayMeta = z.infer<typeof GatewayMetaSchema>;

export const GatewayCurrentEntitySchema = z
  .object({
    id: entityIdSchema,
    updated_at: isoDateTimeSchema.optional(),
  })
  .strict();

export type GatewayCurrentEntity = z.infer<
  typeof GatewayCurrentEntitySchema
>;

export const GatewayErrorSchema = z
  .object({
    code: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/),
    message: z.string().min(1).max(1_000),
    retryable: z.boolean(),
    current: GatewayCurrentEntitySchema.optional(),
  })
  .strict();

export type GatewayError = z.infer<typeof GatewayErrorSchema>;

export const GatewayFailureSchema = z
  .object({
    ok: z.literal(false),
    error: GatewayErrorSchema,
    meta: GatewayMetaSchema.optional(),
  })
  .strict();

export type GatewayFailure = z.infer<typeof GatewayFailureSchema>;

export type GatewaySuccess<T> = {
  ok: true;
  data: T;
  meta?: GatewayMeta | undefined;
};

export type GatewayEnvelope<T> = GatewaySuccess<T> | GatewayFailure;

/** Build a success-envelope schema while preserving the data schema's type. */
export function gatewaySuccessSchema<T extends z.ZodType>(dataSchema: T) {
  return z
    .object({
      ok: z.literal(true),
      data: dataSchema,
      meta: GatewayMetaSchema.optional(),
    })
    .strict();
}

/** Build a complete success/failure schema for a concrete tool result. */
export function gatewayEnvelopeSchema<T extends z.ZodType>(dataSchema: T) {
  return z.discriminatedUnion("ok", [
    gatewaySuccessSchema(dataSchema),
    GatewayFailureSchema,
  ]);
}
