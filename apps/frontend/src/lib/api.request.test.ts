import { describe, it, expect, mock, beforeEach } from "bun:test";

// ─── Mocks for dynamic imports inside ApiClient ───────────────────────────────

const authState = {
  accessToken: "stored-token" as string | null,
  user: { id: "u1" } as { id: string } | null,
  updateAccessToken: mock((_t: string) => {}),
  setUser: mock(() => {}),
  setUnauthenticated: mock(() => {}),
};
mock.module("../stores/authStore", () => ({
  useAuthStore: { getState: () => authState, setState: mock(() => {}) },
}));

const refreshToken = mock(async () => ({ accessToken: "refreshed-token" }));
mock.module("./session", () => ({ refreshToken }));

const decodeExp = mock((_t: string) => null as number | null);
mock.module("./jwt", () => ({ decodeAccessTokenExpMs: decodeExp }));

const { ApiClient, ApiError } = await import("./api");

// ─── Fetch routing ────────────────────────────────────────────────────────────

function res(data: unknown, status = 200, contentLength?: string) {
  return {
    ok: status >= 200 && status < 400,
    status,
    headers: { get: (k: string) => (k === "content-length" ? (contentLength ?? null) : null) },
    json: async () => data,
  };
}

// Response with an empty or non-JSON body: json() rejects like the browser does.
function resBadBody(status: number) {
  return {
    ok: status >= 200 && status < 400,
    status,
    headers: { get: () => null },
    json: async () => {
      throw new SyntaxError("Unexpected end of JSON input");
    },
  };
}

let mainQueue: any[] = [];
let csrfResponse: any;

beforeEach(() => {
  mainQueue = [];
  csrfResponse = res({ csrfToken: "csrf-1" });
  authState.accessToken = "stored-token";
  authState.user = { id: "u1" };
  decodeExp.mockReturnValue(null);
  refreshToken.mockClear();
  authState.updateAccessToken.mockClear();
  (global as any).fetch = mock(async (url: string) => {
    if (String(url).includes("/api/auth/csrf-token")) return csrfResponse;
    return mainQueue.shift() ?? res({});
  });
});

/** The RequestInit of the most recent fetch call. */
const lastInit = () => ((global as any).fetch.mock.calls.at(-1) as any)[1];

describe("ApiClient GET", () => {
  it("returns parsed JSON and attaches the bearer token", async () => {
    mainQueue.push(res({ value: 42 }));
    const out = await new ApiClient("").send<{ value: number }>("GET", "/api/data");
    expect(out).toEqual({ value: 42 });
    const call = lastInit();
    expect(call.headers.Authorization).toBe("Bearer stored-token");
  });

  it("does not attach auth on unauthenticated endpoints", async () => {
    mainQueue.push(res({ ok: true }));
    await new ApiClient("").send("GET", "/api/auth/me");
    const call = lastInit();
    expect(call.headers.Authorization).toBeUndefined();
  });

  it("returns undefined for a 204 No Content response", async () => {
    mainQueue.push(res(undefined, 204));
    const out = await new ApiClient("").send("GET", "/api/data");
    expect(out).toBeUndefined();
  });
});

describe("ApiClient state-changing requests", () => {
  it("fetches a CSRF token and sends it on POST", async () => {
    mainQueue.push(res({ created: true }));
    await new ApiClient("").send("POST", "/api/things", { name: "x" });
    const call = lastInit();
    expect(call.headers["X-CSRF-Token"]).toBe("csrf-1");
    expect(call.headers["Content-Type"]).toBe("application/json");
    expect(call.method).toBe("POST");
    expect(call.body).toBe(JSON.stringify({ name: "x" }));
  });

  it.each(["PATCH", "DELETE"] as const)("sends the CSRF token and body on %s", async (method) => {
    mainQueue.push(res({ ok: true }));
    await new ApiClient("").send(method, "/api/things/1", { a: 1 });
    expect(lastInit()).toMatchObject({ method, body: JSON.stringify({ a: 1 }) });
    expect(lastInit().headers["X-CSRF-Token"]).toBe("csrf-1");
  });

  it("retries once with a fresh CSRF token on FST_CSRF_INVALID_TOKEN", async () => {
    mainQueue.push(res({ error: { code: "FST_CSRF_INVALID_TOKEN" } }, 403));
    mainQueue.push(res({ ok: true }));
    const out = await new ApiClient("").send<{ ok: boolean }>("PUT", "/api/things/1", { a: 1 });
    expect(out).toEqual({ ok: true });
  });
});

describe("ApiClient error handling", () => {
  it("throws an ApiError carrying the server message and status", async () => {
    mainQueue.push(res({ error: { message: "Nope", code: "BAD" } }, 400));
    await expect(new ApiClient("").send("GET", "/api/data")).rejects.toMatchObject({
      message: "Nope",
      code: "BAD",
      statusCode: 400,
    });
  });

  it("throws a real Error so `instanceof Error` call sites keep the server message", async () => {
    mainQueue.push(res({ error: { message: "Managed elsewhere", code: "VALIDATION" } }, 400));
    const err = await new ApiClient("").send("DELETE", "/api/data/1").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as Error).message).toBe("Managed elsewhere");
  });

  it("maps a thrown network failure to a statusCode 0 ApiError", async () => {
    (global as any).fetch = mock(async () => {
      throw new Error("connection refused");
    });
    await expect(new ApiClient("").send("GET", "/api/data")).rejects.toMatchObject({
      message: "Network error",
      statusCode: 0,
    });
  });

  it.each([
    ["a JSON 401", () => res({ error: { message: "expired" } }, 401)],
    ["an empty-body 401 (#141)", () => resBadBody(401)],
  ])("refreshes the token and retries once on %s", async (_name, first) => {
    mainQueue.push(first());
    mainQueue.push(res({ value: "ok" }));
    const out = await new ApiClient("").send<{ value: string }>("GET", "/api/data");
    expect(out).toEqual({ value: "ok" });
    expect(refreshToken).toHaveBeenCalled();
    expect(authState.updateAccessToken).toHaveBeenCalledWith("refreshed-token");
  });

  it.each([
    // The real status surfaces for a non-JSON body, not statusCode 0.
    [502, { message: "Request failed", statusCode: 502 }],
    // A 429 is not treated as a 401.
    [429, { statusCode: 429 }],
  ])("rejects a non-JSON %i with its status and no refresh (#141)", async (status, expected) => {
    mainQueue.push(resBadBody(status));
    await expect(new ApiClient("").send("GET", "/api/data")).rejects.toMatchObject(expected);
    expect(refreshToken).not.toHaveBeenCalled();
  });
});

describe("ApiClient pre-flight refresh on request", () => {
  it("pre-emptively refreshes a token close to expiry", async () => {
    decodeExp.mockReturnValue(Date.now() + 1000); // inside 5s window
    mainQueue.push(res({ value: "ok" }));
    await new ApiClient("").send("GET", "/api/data");
    expect(refreshToken).toHaveBeenCalled();
    expect(lastInit().headers.Authorization).toBe("Bearer refreshed-token");
  });

  it("uses a token with plenty of life left unchanged", async () => {
    decodeExp.mockReturnValue(Date.now() + 60_000);
    mainQueue.push(res({ value: "ok" }));
    await new ApiClient("").send("GET", "/api/data");
    expect(refreshToken).not.toHaveBeenCalled();
  });
});

describe("ApiClient.fetchCsrfToken retry", () => {
  it("retries on a 5xx then succeeds", async () => {
    let csrfCalls = 0;
    (global as any).fetch = mock(async (url: string) => {
      if (String(url).includes("/api/auth/csrf-token")) {
        csrfCalls++;
        return csrfCalls === 1 ? res({}, 503) : res({ csrfToken: "csrf-2" });
      }
      return res({ ok: true });
    });
    await new ApiClient("").send("POST", "/api/things", { a: 1 });
    expect(csrfCalls).toBe(2);
    expect(lastInit().headers["X-CSRF-Token"]).toBe("csrf-2");
  }, 10_000);
});
