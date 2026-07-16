import { afterEach, describe, expect, it, vi } from "vitest";

import { DstaskerClient, type FetchLike } from "./client.js";

const ACCESS_TOKEN = "test-access-token";

afterEach(() => {
  vi.useRealTimers();
});

describe("DstaskerClient", () => {
  it("maps work context input to the public context endpoint", async () => {
    const envelope = {
      ok: true,
      data: { date: "2026-07-16", today: [], overdue: [], goals: [] },
    };
    const fetchMock = asFetch(vi.fn(async () => jsonResponse(envelope)));
    const client = makeClient(fetchMock);

    await expect(
      client.getWorkContext({
        date: "2026-07-16",
        include_overdue: true,
        limit: 25,
      }),
    ).resolves.toEqual(envelope);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [input, init] = vi.mocked(fetchMock).mock.calls[0]!;
    expect(String(input)).toBe(
      "https://gateway.example/api/v1/integrations/agent/context?date=2026-07-16&include_overdue=true&limit=25",
    );
    expect(init).toMatchObject({
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${ACCESS_TOKEN}`,
        "X-Client-Id": "codex-test",
      },
    });
    expect(
      (init?.headers as Record<string, string>)["Content-Type"],
    ).toBeUndefined();
    expect(
      (init?.headers as Record<string, string>)["Idempotency-Key"],
    ).toBeUndefined();
  });

  it("maps task search fields to query parameters and omits undefined fields", async () => {
    const fetchMock = asFetch(
      vi.fn(async () => jsonResponse({ ok: true, data: [] })),
    );
    const client = makeClient(fetchMock);

    await client.searchTasks({
      query: "release checklist",
      goal_id: "goal/alpha",
      limit: 10,
    });

    const [input] = vi.mocked(fetchMock).mock.calls[0]!;
    expect(String(input)).toBe(
      "https://gateway.example/api/v1/integrations/agent/tasks?query=release+checklist&goal_id=goal%2Falpha&limit=10",
    );
  });

  it("uses request_id only as the create-task idempotency key", async () => {
    const envelope = {
      ok: true,
      data: {
        id: "task-1",
        title: "Ship release",
        status: "inbox",
        updated_at: "2026-07-16T00:00:00Z",
      },
    };
    const fetchMock = asFetch(vi.fn(async () => jsonResponse(envelope)));
    const client = makeClient(fetchMock);

    await expect(
      client.createTask({
        title: "Ship release",
        description: "Synthetic test task",
        due_date: "2026-07-20",
        goal_id: "goal-1",
        tags: ["release", "test"],
        request_id: "req-create-1",
      }),
    ).resolves.toEqual(envelope);

    const [input, init] = vi.mocked(fetchMock).mock.calls[0]!;
    expect(String(input)).toBe(
      "https://gateway.example/api/v1/integrations/agent/tasks",
    );
    expect(init).toMatchObject({
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${ACCESS_TOKEN}`,
        "Content-Type": "application/json",
        "Idempotency-Key": "req-create-1",
        "X-Client-Id": "codex-test",
      },
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      title: "Ship release",
      description: "Synthetic test task",
      due_date: "2026-07-20",
      goal_id: "goal-1",
      tags: ["release", "test"],
    });
    expect(String(init?.body)).not.toContain("req-create-1");
  });

  it("puts task_id in the comment URL and sends only comment content", async () => {
    const envelope = {
      ok: true,
      data: {
        id: "comment-1",
        task_id: "task/one",
        content: "Ready for review",
        created_at: "2026-07-16T00:00:00Z",
      },
    };
    const fetchMock = asFetch(vi.fn(async () => jsonResponse(envelope)));
    const client = makeClient(fetchMock);

    await expect(
      client.addTaskComment({
        task_id: "task/one",
        content: "Ready for review",
        request_id: "req-comment-1",
      }),
    ).resolves.toEqual(envelope);

    const [input, init] = vi.mocked(fetchMock).mock.calls[0]!;
    expect(String(input)).toBe(
      "https://gateway.example/api/v1/integrations/agent/tasks/task%2Fone/comments",
    );
    expect((init?.headers as Record<string, string>)["Idempotency-Key"]).toBe(
      "req-comment-1",
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      content: "Ready for review",
    });
  });

  it("refuses a write without a non-empty idempotency key", async () => {
    const fetchMock = asFetch(
      vi.fn(async () => jsonResponse({ ok: true, data: {} })),
    );
    const client = makeClient(fetchMock);

    const result = await client.createTask({
      title: "Synthetic task",
      request_id: "",
    });

    expect(result).toEqual({
      ok: false,
      error: {
        code: "invalid_request",
        message: "A non-empty idempotency key is required for write requests.",
        retryable: false,
      },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps non-2xx responses without reading or leaking the response body", async () => {
    const json = vi.fn(async () => ({
      token: ACCESS_TOKEN,
      private_task: "do not expose",
    }));
    const fetchMock = asFetch(
      vi.fn(async () =>
        Promise.resolve({ ok: false, status: 503, json } as unknown as Response),
      ),
    );
    const client = makeClient(fetchMock);

    const result = await client.searchTasks({ query: "private query" });

    expect(result).toEqual({
      ok: false,
      error: {
        code: "http_error",
        message: "Request failed with HTTP status 503.",
        retryable: true,
      },
    });
    expect(json).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain(ACCESS_TOKEN);
    expect(JSON.stringify(result)).not.toContain("do not expose");
    expect(JSON.stringify(result)).not.toContain("private query");
  });

  it("redacts network exception details", async () => {
    const fetchMock = asFetch(
      vi.fn(async () => {
        throw new Error(`socket failed for Bearer ${ACCESS_TOKEN}: private body`);
      }),
    );
    const client = makeClient(fetchMock);

    const result = await client.getWorkContext({});

    expect(result).toEqual({
      ok: false,
      error: {
        code: "network_error",
        message: "The Integration API request could not be completed.",
        retryable: true,
      },
    });
    expect(JSON.stringify(result)).not.toContain(ACCESS_TOKEN);
    expect(JSON.stringify(result)).not.toContain("private body");
  });

  it("aborts and safely maps requests that exceed timeoutMs", async () => {
    vi.useFakeTimers();
    let requestSignal: AbortSignal | undefined;
    const fetchMock = asFetch(
      vi.fn((_input: Parameters<FetchLike>[0], init?: RequestInit) => {
        requestSignal = init?.signal ?? undefined;
        return new Promise<Response>(() => undefined);
      }),
    );
    const client = makeClient(fetchMock, 50);

    const resultPromise = client.searchTasks({ query: "timeout test" });
    await vi.advanceTimersByTimeAsync(50);

    await expect(resultPromise).resolves.toEqual({
      ok: false,
      error: {
        code: "timeout",
        message: "The Integration API request timed out.",
        retryable: true,
      },
    });
    expect(requestSignal?.aborted).toBe(true);
  });

  it("maps malformed successful JSON to a safe invalid-response error", async () => {
    const fetchMock = asFetch(
      vi.fn(async () => jsonResponse({ task: "private malformed payload" })),
    );
    const client = makeClient(fetchMock);

    const result = await search(client);

    expect(result).toEqual({
      ok: false,
      error: {
        code: "invalid_response",
        message: "The Integration API returned an invalid response.",
        retryable: false,
      },
    });
    expect(JSON.stringify(result)).not.toContain("private malformed payload");
  });

  it("rejects unexpected fields in a successful payload instead of forwarding them", async () => {
    const fetchMock = asFetch(
      vi.fn(async () =>
        jsonResponse({
          ok: true,
          data: [
            {
              id: "task-1",
              title: "Synthetic task",
              status: "inbox",
              updated_at: "2026-07-16T00:00:00Z",
              internal_prompt: "private implementation detail",
            },
          ],
        }),
      ),
    );
    const client = makeClient(fetchMock);

    const result = await client.searchTasks({ query: "synthetic" });

    expect(result).toEqual({
      ok: false,
      error: {
        code: "invalid_response",
        message: "The Integration API returned an invalid response.",
        retryable: false,
      },
    });
    expect(JSON.stringify(result)).not.toContain("private implementation detail");
  });

  it("requires HTTPS except for loopback development URLs", () => {
    expect(() =>
      new DstaskerClient({
        baseUrl: "http://api.example.test/api/v1",
        accessToken: ACCESS_TOKEN,
        clientId: "codex-test",
      }),
    ).toThrow("baseUrl must use HTTPS unless it targets loopback.");

    expect(
      new DstaskerClient({
        baseUrl: "http://127.0.0.1:8000/api/v1",
        accessToken: ACCESS_TOKEN,
        clientId: "codex-test",
      }),
    ).toBeInstanceOf(DstaskerClient);
  });

  it("rejects oversized successful responses before forwarding any content", async () => {
    const privatePayload = "private".repeat(80_000);
    const fetchMock = asFetch(
      vi.fn(async () =>
        new Response(privatePayload, {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    const client = makeClient(fetchMock);

    const result = await client.searchTasks({ query: "synthetic" });

    expect(result).toEqual({
      ok: false,
      error: {
        code: "invalid_response",
        message: "The Integration API returned an invalid response.",
        retryable: false,
      },
    });
    expect(JSON.stringify(result)).not.toContain("private");
  });
});

function makeClient(
  fetchImplementation: FetchLike,
  timeoutMs?: number,
): DstaskerClient {
  return new DstaskerClient({
    baseUrl: "https://gateway.example/api/v1",
    accessToken: ACCESS_TOKEN,
    clientId: "codex-test",
    fetch: fetchImplementation,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
}

function asFetch(value: unknown): FetchLike {
  return value as FetchLike;
}

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function search(client: DstaskerClient) {
  return client.searchTasks({ query: "test" });
}
