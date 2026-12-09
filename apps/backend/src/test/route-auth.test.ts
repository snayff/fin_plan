import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import type { FastifyInstance, RouteOptions } from "fastify";
import { buildApp } from "../app";
import { authMiddleware, userOnlyAuth } from "../middleware/auth.middleware";

/**
 * Every route must authenticate before anything else runs, unless it is one of
 * the public routes listed in docs/3. architecture/system/authorisation-model.md.
 *
 * This walks Fastify's real route table, so a new route that forgets
 * `preHandler: [authMiddleware]` fails here, even though its own route test
 * (which mocks the middleware) would pass.
 */

const PUBLIC_ROUTES = [
  "GET /health",
  "GET /api/auth/csrf-token",
  "POST /api/auth/register",
  "POST /api/auth/login",
  "POST /api/auth/refresh",
  "POST /api/auth/forgot-password",
  "POST /api/auth/reset-password",
  "GET /api/auth/invite/:token",
  "POST /api/auth/invite/:token/accept",
] as const;

const AUTH_HANDLERS: readonly unknown[] = [authMiddleware, userOnlyAuth];

interface RegisteredRoute {
  key: string;
  preHandler: RouteOptions["preHandler"];
}

function routeKeys(route: RouteOptions): string[] {
  const methods = Array.isArray(route.method) ? route.method : [route.method];
  const url = route.url.length > 1 && route.url.endsWith("/") ? route.url.slice(0, -1) : route.url;
  return methods.filter((m) => m !== "HEAD" && m !== "OPTIONS").map((m) => `${m} ${url}`);
}

/** Non-public routes whose first preHandler is not an auth middleware. */
function routesMissingAuth(routes: RegisteredRoute[], publicRoutes: readonly string[]): string[] {
  const open = new Set(publicRoutes);
  return routes
    .filter(({ key }) => !open.has(key))
    .filter(({ preHandler }) => {
      const handlers: unknown[] = preHandler === undefined ? [] : [preHandler].flat();
      return !AUTH_HANDLERS.includes(handlers[0]);
    })
    .map(({ key }) => key)
    .sort();
}

describe("route-table auth", () => {
  let app: FastifyInstance;
  const routes: RegisteredRoute[] = [];

  beforeAll(async () => {
    app = await buildApp({
      onRoute: (route) => {
        for (const key of routeKeys(route)) routes.push({ key, preHandler: route.preHandler });
      },
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("sees the whole route table", () => {
    expect(routes.length).toBeGreaterThan(100);
  });

  it("every non-public route runs authMiddleware or userOnlyAuth first", () => {
    expect(routesMissingAuth(routes, PUBLIC_ROUTES)).toEqual([]);
  });

  it("every public route in the allowlist exists", () => {
    const registered = new Set(routes.map((r) => r.key));
    expect(PUBLIC_ROUTES.filter((key) => !registered.has(key))).toEqual([]);
  });

  it("public routes do not carry auth (the allowlist is not stale)", () => {
    const open = new Set<string>(PUBLIC_ROUTES);
    const authed = routes
      .filter((r) => open.has(r.key))
      .filter((r) => routesMissingAuth([r], []).length === 0)
      .map((r) => r.key);
    expect(authed).toEqual([]);
  });
});

describe("routesMissingAuth", () => {
  const noop = async () => {};

  it("flags a route that forgets auth", () => {
    expect(routesMissingAuth([{ key: "GET /api/new-thing", preHandler: undefined }], [])).toEqual([
      "GET /api/new-thing",
    ]);
  });

  it("flags a route whose auth does not run first", () => {
    expect(
      routesMissingAuth([{ key: "POST /api/x", preHandler: [noop, authMiddleware] }], [])
    ).toEqual(["POST /api/x"]);
  });

  it("accepts either auth middleware, alone or as an array", () => {
    expect(
      routesMissingAuth(
        [
          { key: "GET /api/a", preHandler: authMiddleware },
          { key: "GET /api/b", preHandler: [userOnlyAuth, noop] },
        ],
        []
      )
    ).toEqual([]);
  });

  it("skips an allowlisted public route", () => {
    expect(
      routesMissingAuth([{ key: "POST /api/auth/login", preHandler: undefined }], PUBLIC_ROUTES)
    ).toEqual([]);
  });
});
