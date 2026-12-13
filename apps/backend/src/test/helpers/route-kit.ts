import { mock, it, expect, beforeAll, afterAll, beforeEach, type Mock } from "bun:test";
import type {
  FastifyInstance,
  FastifyPluginAsync,
  HTTPMethods,
  InjectOptions,
  LightMyRequestResponse,
} from "fastify";
import { buildTestApp } from "./fastify";
import { errorHandler } from "../../middleware/errorHandler";
import { AuthenticationError } from "../../utils/errors";

/**
 * Route-test kit: one Fastify app per test file, a mocked auth middleware the
 * test steers through `authState`, service mocks that reset to their defaults
 * before every test, and `it.each` tables for the cases every route shares
 * (401 without a token, role gates, 400/404 rejections).
 *
 *   const svc = serviceMock({ list: [], create: { id: "x" } });
 *   mock.module("../services/x.service", () => ({ xService: svc }));
 *   mockAuthModule();
 *   import { xRoutes } from "./x.routes";
 *
 *   const api = useRouteApp(xRoutes, "/api/x", { mocks: [svc] });
 *   itRequiresAuth(api, [{ method: "GET", url: "/api/x" }]);
 *
 * Requests go out with a bearer token unless `auth: false` is passed.
 */

export type Role = "owner" | "admin" | "member";
export type AnyMock = Mock<(...args: any[]) => any>;

export const AUTH = { authorization: "Bearer valid-token" } as const;
/** One character past ID_MAX (64), so idSchema rejects it. */
export const OVERSIZED_ID = "x".repeat(65);

// ─── Auth ─────────────────────────────────────────────────────────────────────

export interface AuthState {
  userId: string;
  email: string;
  name: string;
  /** Household role on request.user; undefined leaves it off. */
  role: Role | undefined;
  householdId: string;
  /** False makes authMiddleware fail as it does for a user with no active household. */
  activeHousehold: boolean;
}

const AUTH_DEFAULTS: AuthState = {
  userId: "user-1",
  email: "test@test.com",
  name: "Test User",
  role: "owner",
  householdId: "hh-1",
  activeHousehold: true,
};

/** What the mocked middleware attaches; reset before every test by useRouteApp. */
export const authState: AuthState = { ...AUTH_DEFAULTS };
let fileAuthDefaults: Partial<AuthState> = {};

function requireBearer(req: any): void {
  if (!req.headers.authorization?.startsWith("Bearer ")) {
    throw new AuthenticationError("No authorization token provided");
  }
}

function attachUser(req: any): void {
  const { userId, email, name, role } = authState;
  req.user = { userId, email, name, role };
}

const authImpl = async (req: any) => {
  requireBearer(req);
  if (!authState.activeHousehold) throw new AuthenticationError("No active household");
  attachUser(req);
  req.householdId = authState.householdId;
};
const userOnlyImpl = async (req: any) => {
  requireBearer(req);
  attachUser(req);
};

export const authMiddleware: AnyMock = mock(authImpl);
export const userOnlyAuth: AnyMock = mock(userOnlyImpl);

/** Replace the auth middleware module with the kit's mocks. */
export function mockAuthModule(): void {
  mock.module("../../middleware/auth.middleware", () => ({ authMiddleware, userOnlyAuth }));
}

function resetAuth(): void {
  Object.assign(authState, AUTH_DEFAULTS, fileAuthDefaults);
  authMiddleware.mockReset();
  authMiddleware.mockImplementation(authImpl);
  userOnlyAuth.mockReset();
  userOnlyAuth.mockImplementation(userOnlyImpl);
}

// ─── Service mocks ────────────────────────────────────────────────────────────

type MockDefaults = Record<string, unknown>;
const defaultsOf = new WeakMap<object, MockDefaults>();

function asImpl(value: unknown): (...args: any[]) => any {
  return typeof value === "function"
    ? (value as (...args: any[]) => any)
    : () => Promise.resolve(value);
}

/**
 * An object of mocks, one per key. A function value is the mock's default
 * implementation; any other value is what it resolves to. `resetMocks` (run
 * before every test by useRouteApp) puts every default back.
 */
export function serviceMock<T extends MockDefaults>(defaults: T): { [K in keyof T]: AnyMock } {
  const svc = Object.fromEntries(
    Object.entries(defaults).map(([key, value]) => [key, mock(asImpl(value))])
  ) as { [K in keyof T]: AnyMock };
  defaultsOf.set(svc, defaults);
  return svc;
}

/** Clear calls and queued implementations, and restore each mock's default. */
export function resetMocks(...services: object[]): void {
  for (const svc of services) {
    const defaults = defaultsOf.get(svc);
    for (const [key, fn] of Object.entries(svc)) {
      const m = fn as Partial<AnyMock>;
      if (typeof m?.mockReset !== "function") continue;
      m.mockReset();
      if (defaults && key in defaults) m.mockImplementation!(asImpl(defaults[key]));
    }
  }
}

// ─── App and requests ─────────────────────────────────────────────────────────

export interface RouteRequest {
  method: HTTPMethods;
  url: string;
  payload?: InjectOptions["payload"];
  headers?: Record<string, string>;
  cookies?: Record<string, string>;
  /** Send the bearer token (default true). */
  auth?: boolean;
}

type Opts = Omit<RouteRequest, "method" | "url" | "payload">;

export interface RouteApi {
  readonly app: FastifyInstance;
  inject(req: RouteRequest): Promise<LightMyRequestResponse>;
  get(url: string, opts?: Opts): Promise<LightMyRequestResponse>;
  delete(url: string, payload?: unknown, opts?: Opts): Promise<LightMyRequestResponse>;
  post(url: string, payload?: unknown, opts?: Opts): Promise<LightMyRequestResponse>;
  put(url: string, payload?: unknown, opts?: Opts): Promise<LightMyRequestResponse>;
  patch(url: string, payload?: unknown, opts?: Opts): Promise<LightMyRequestResponse>;
  /** A CSRF token plus its secret cookie (joined to `extraCookies`). */
  csrf(extraCookies?: string): Promise<{ token: string; cookie: string }>;
  /** Headers carrying a valid CSRF token and its secret cookie. */
  csrfHeaders(extraCookies?: string): Promise<Record<string, string>>;
}

export interface RouteAppOptions {
  /** Service mocks reset to their defaults before every test. */
  mocks?: object[];
  /** This file's auth defaults (merged over the kit's before every test). */
  auth?: Partial<AuthState>;
  /** Route that issues CSRF tokens; by default the kit registers its own. */
  csrfUrl?: string;
}

const KIT_CSRF_URL = "/__test/csrf";

/** Build one app for the file (with the real error handler) and reset mocks before each test. */
export function useRouteApp(
  plugin: FastifyPluginAsync<any>,
  prefix: string,
  options: RouteAppOptions = {}
): RouteApi {
  let app: FastifyInstance | undefined;
  const csrfUrl = options.csrfUrl ?? KIT_CSRF_URL;

  beforeAll(async () => {
    app = await buildTestApp();
    app.setErrorHandler(errorHandler);
    if (!options.csrfUrl) {
      app.get(KIT_CSRF_URL, async (_req, reply) => ({ csrfToken: await reply.generateCsrf() }));
    }
    await app.register(plugin, { prefix });
    await app.ready();
  });
  afterAll(async () => {
    await app?.close();
  });
  beforeEach(() => {
    fileAuthDefaults = options.auth ?? {};
    resetAuth();
    resetMocks(...(options.mocks ?? []));
  });

  const inject = (req: RouteRequest) => {
    if (!app) throw new Error("useRouteApp: the app is built in beforeAll");
    const { auth = true, headers, ...rest } = req;
    return app.inject({ ...rest, headers: { ...(auth ? AUTH : {}), ...headers } });
  };
  const withBody =
    (method: HTTPMethods) =>
    (url: string, payload?: unknown, opts: Opts = {}) =>
      inject({
        method,
        url,
        ...(payload === undefined ? {} : { payload: payload as any }),
        ...opts,
      });

  const csrf = async (extraCookies = "") => {
    const res = await inject({ method: "GET", url: csrfUrl, auth: false });
    expect(res.statusCode).toBe(200);
    const raw = res.headers["set-cookie"];
    const cookies = (Array.isArray(raw) ? raw : [raw]) as string[];
    const secret = cookies.find((c) => c?.startsWith("_csrf="))!.split(";")[0]!;
    return {
      token: res.json().csrfToken as string,
      cookie: extraCookies ? `${secret}; ${extraCookies}` : secret,
    };
  };

  return {
    get app() {
      if (!app) throw new Error("useRouteApp: the app is built in beforeAll");
      return app;
    },
    inject,
    get: (url, opts = {}) => inject({ method: "GET", url, ...opts }),
    delete: withBody("DELETE"),
    post: withBody("POST"),
    put: withBody("PUT"),
    patch: withBody("PATCH"),
    csrf,
    csrfHeaders: async (extraCookies) => {
      const { token, cookie } = await csrf(extraCookies);
      return { "x-csrf-token": token, cookie };
    },
  };
}

// ─── Shared case tables ───────────────────────────────────────────────────────

export interface RouteCase {
  method: HTTPMethods;
  url: string;
  payload?: unknown;
  /** Mocks that must not have been called (the request stopped before them). */
  notCalled?: AnyMock[];
}

export interface RejectCase extends RouteCase {
  /** What the case is about, appended to the test name. */
  name?: string;
  /** Expected `error.code` in the response body. */
  code?: string;
}

const label = (c: RouteCase & { name?: string }) =>
  `${c.method} ${c.url.length > 70 ? `${c.url.slice(0, 70)}…` : c.url}${c.name ? ` (${c.name})` : ""}`;

function send(api: RouteApi, c: RouteCase, auth = true) {
  return api.inject({
    method: c.method,
    url: c.url,
    auth,
    ...(c.payload === undefined ? {} : { payload: c.payload as any }),
  });
}

function expectNotCalled(c: RouteCase) {
  for (const m of c.notCalled ?? []) expect(m).not.toHaveBeenCalled();
}

/** Each route answers 401 without a bearer token. */
export function itRequiresAuth(api: RouteApi, cases: RouteCase[]): void {
  it.each(cases.map((c) => [label(c), c] as const))("%s returns 401 without auth", async (_, c) => {
    const res = await send(api, c, false);
    expect(res.statusCode).toBe(401);
    expectNotCalled(c);
  });
}

/** Each request is rejected with `status` (and `code`, when given) before reaching `notCalled`. */
export function itRejects(api: RouteApi, status: number, cases: RejectCase[]): void {
  it.each(cases.map((c) => [label(c), c] as const))(`%s returns ${status}`, async (_, c) => {
    const res = await send(api, c);
    expect(res.statusCode).toBe(status);
    if (c.code) expect(res.json().error.code).toBe(c.code);
    expectNotCalled(c);
  });
}

/** The request answers each role with its status. */
export function itGatesRoles(
  api: RouteApi,
  c: RouteCase,
  expected: Partial<Record<Role, number>>,
  after?: (res: LightMyRequestResponse, role: Role) => void
): void {
  const rows = (Object.entries(expected) as [Role, number][]).map(
    ([role, status]) => [label(c), role, status] as const
  );
  it.each(rows)("%s as %s returns %d", async (_, role, status) => {
    authState.role = role;
    const res = await send(api, c);
    expect(res.statusCode).toBe(status);
    if (status >= 400) expectNotCalled(c);
    after?.(res, role);
  });
}
