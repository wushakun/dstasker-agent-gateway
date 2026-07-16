import {
  CommentSummarySchema,
  gatewayEnvelopeSchema,
  TaskSearchResultSchema,
  TaskSummarySchema,
  WorkContextSchema,
} from "@dstasker/tool-contracts";
import type {
  AddTaskCommentInput,
  CommentSummary,
  CreateTaskInput,
  GatewayEnvelope,
  GetWorkContextInput,
  SearchTasksInput,
  TaskSummary,
  WorkContext,
} from "@dstasker/tool-contracts";

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 512 * 1024;

export type FetchLike = typeof globalThis.fetch;

export interface DstaskerClientConfig {
  baseUrl: string;
  accessToken: string;
  clientId: string;
  fetch?: FetchLike;
  timeoutMs?: number;
}

type HttpMethod = "GET" | "POST";

interface RequestOptions {
  method: HttpMethod;
  path: string;
  body?: Readonly<Record<string, unknown>>;
  idempotencyKey?: string;
}

interface SafeParser<T> {
  safeParse(value: unknown):
    | { success: true; data: T }
    | { success: false };
}

const WorkContextEnvelopeSchema = gatewayEnvelopeSchema(WorkContextSchema);
const TaskSearchEnvelopeSchema = gatewayEnvelopeSchema(TaskSearchResultSchema);
const TaskEnvelopeSchema = gatewayEnvelopeSchema(TaskSummarySchema);
const CommentEnvelopeSchema = gatewayEnvelopeSchema(CommentSummarySchema);

/**
 * Minimal authenticated client for the public 达事清单 agent Integration API.
 *
 * This layer deliberately contains no task-domain rules. Its only jobs are
 * request mapping, authentication, timeouts, and safe transport errors.
 */
export class DstaskerClient {
  readonly #baseUrl: URL;
  readonly #accessToken: string;
  readonly #clientId: string;
  readonly #fetch: FetchLike;
  readonly #timeoutMs: number;

  constructor(config: DstaskerClientConfig) {
    this.#baseUrl = normalizeBaseUrl(config.baseUrl);
    this.#accessToken = requireNonEmpty(config.accessToken, "accessToken");
    this.#clientId = requireNonEmpty(config.clientId, "clientId");
    this.#fetch = config.fetch ?? globalThis.fetch;
    this.#timeoutMs = normalizeTimeout(config.timeoutMs);

    if (typeof this.#fetch !== "function") {
      throw new TypeError("A fetch implementation is required.");
    }
  }

  getWorkContext(
    input: GetWorkContextInput,
  ): Promise<GatewayEnvelope<WorkContext>> {
    const query = new URLSearchParams();
    appendQueryValue(query, "date", input.date);
    appendQueryValue(query, "include_overdue", input.include_overdue);
    appendQueryValue(query, "limit", input.limit);

    return this.#request<WorkContext>(
      {
        method: "GET",
        path: withQuery("integrations/agent/context", query),
      },
      WorkContextEnvelopeSchema,
    );
  }

  searchTasks(
    input: SearchTasksInput,
  ): Promise<GatewayEnvelope<TaskSummary[]>> {
    const query = new URLSearchParams();
    appendQueryValue(query, "query", input.query);
    appendQueryValue(query, "status", input.status);
    appendQueryValue(query, "goal_id", input.goal_id);
    appendQueryValue(query, "limit", input.limit);

    return this.#request<TaskSummary[]>(
      {
        method: "GET",
        path: withQuery("integrations/agent/tasks", query),
      },
      TaskSearchEnvelopeSchema,
    );
  }

  createTask(input: CreateTaskInput): Promise<GatewayEnvelope<TaskSummary>> {
    return this.#request<TaskSummary>(
      {
        method: "POST",
        path: "integrations/agent/tasks",
        idempotencyKey: input.request_id,
        body: compactObject({
          title: input.title,
          description: input.description,
          due_date: input.due_date,
          quadrant: input.quadrant,
          goal_id: input.goal_id,
          tags: input.tags,
        }),
      },
      TaskEnvelopeSchema,
    );
  }

  addTaskComment(
    input: AddTaskCommentInput,
  ): Promise<GatewayEnvelope<CommentSummary>> {
    return this.#request<CommentSummary>(
      {
        method: "POST",
        path: `integrations/agent/tasks/${encodeURIComponent(input.task_id)}/comments`,
        idempotencyKey: input.request_id,
        body: { content: input.content },
      },
      CommentEnvelopeSchema,
    );
  }

  async #request<T>(
    options: RequestOptions,
    parser: SafeParser<GatewayEnvelope<T>>,
  ): Promise<GatewayEnvelope<T>> {
    if (
      options.method === "POST" &&
      (typeof options.idempotencyKey !== "string" ||
        options.idempotencyKey.trim() === "")
    ) {
      return failure(
        "invalid_request",
        "A non-empty idempotency key is required for write requests.",
        false,
      );
    }

    const controller = new AbortController();
    const headers: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${this.#accessToken}`,
      "X-Client-Id": this.#clientId,
    };

    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    if (options.idempotencyKey !== undefined) {
      headers["Idempotency-Key"] = options.idempotencyKey;
    }

    const init: RequestInit = {
      method: options.method,
      headers,
      signal: controller.signal,
    };

    if (options.body !== undefined) {
      try {
        init.body = JSON.stringify(options.body);
      } catch {
        return failure(
          "invalid_request",
          "The request could not be serialized.",
          false,
        );
      }
    }

    let timedOut = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
        reject(new Error("request_timeout"));
      }, this.#timeoutMs);
    });

    try {
      const response = await Promise.race([
        this.#fetch(new URL(options.path, this.#baseUrl), init),
        timeoutPromise,
      ]);

      if (!response.ok) {
        // Do not read or forward the response body. Integration errors may
        // contain private task content or upstream diagnostic details.
        return failure(
          "http_error",
          `Request failed with HTTP status ${response.status}.`,
          isRetryableStatus(response.status),
        );
      }

      let payload: unknown;
      try {
        // Keep the same deadline active while the response body is parsed.
        // A stalled or truncated body must not bypass timeoutMs.
        payload = await Promise.race([
          readJsonWithLimit(response, MAX_RESPONSE_BYTES),
          timeoutPromise,
        ]);
      } catch {
        if (timedOut) {
          return failure(
            "timeout",
            "The Integration API request timed out.",
            true,
          );
        }

        return failure(
          "invalid_response",
          "The Integration API returned an invalid response.",
          false,
        );
      }

      const parsed = parser.safeParse(payload);
      if (!parsed.success) {
        return failure(
          "invalid_response",
          "The Integration API returned an invalid response.",
          false,
        );
      }

      return parsed.data;
    } catch {
      if (timedOut) {
        return failure("timeout", "The Integration API request timed out.", true);
      }

      return failure(
        "network_error",
        "The Integration API request could not be completed.",
        true,
      );
    } finally {
      if (timeout !== undefined) {
        clearTimeout(timeout);
      }
    }
  }
}

function normalizeBaseUrl(value: string): URL {
  let baseUrl: URL;
  try {
    baseUrl = new URL(value);
  } catch {
    // Never reflect configuration values: URLs can accidentally contain
    // credentials or other secrets.
    throw new TypeError("baseUrl must be a valid HTTP(S) URL.");
  }

  if (
    (baseUrl.protocol !== "https:" && baseUrl.protocol !== "http:") ||
    baseUrl.username !== "" ||
    baseUrl.password !== "" ||
    baseUrl.search !== "" ||
    baseUrl.hash !== ""
  ) {
    throw new TypeError(
      "baseUrl must be an HTTP(S) URL without credentials, query, or hash.",
    );
  }

  if (baseUrl.protocol === "http:" && !isLoopbackHost(baseUrl.hostname)) {
    throw new TypeError("baseUrl must use HTTPS unless it targets loopback.");
  }

  if (!baseUrl.pathname.endsWith("/")) {
    baseUrl.pathname += "/";
  }

  return baseUrl;
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

function requireNonEmpty(value: string, name: string): string {
  if (value.trim() === "") {
    throw new TypeError(`${name} must not be empty.`);
  }
  return value;
}

function normalizeTimeout(value: number | undefined): number {
  if (value === undefined) {
    return DEFAULT_TIMEOUT_MS;
  }

  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError("timeoutMs must be a positive integer.");
  }

  return value;
}

function appendQueryValue(
  query: URLSearchParams,
  key: string,
  value: string | number | boolean | undefined,
): void {
  if (value !== undefined) {
    query.set(key, String(value));
  }
}

function withQuery(path: string, query: URLSearchParams): string {
  const serialized = query.toString();
  return serialized === "" ? path : `${path}?${serialized}`;
}

function compactObject(
  input: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(input).filter((entry) => entry[1] !== undefined),
  );
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

async function readJsonWithLimit(response: Response, maxBytes: number): Promise<unknown> {
  const contentLength = response.headers.get("content-length");
  if (contentLength !== null) {
    const declaredBytes = Number(contentLength);
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      throw new Error("response_too_large");
    }
  }

  if (response.body === null) {
    throw new Error("empty_response");
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new Error("response_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

function failure<T>(
  code: string,
  message: string,
  retryable: boolean,
): GatewayEnvelope<T> {
  return {
    ok: false,
    error: { code, message, retryable },
  };
}
