import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import type { FastifyInstance } from "fastify";
import { apiContract } from "@finplan/shared";
import { buildAppWithRouteList, contractViolation, matchRoute } from "./helpers/contract";

describe("API contract coverage", () => {
  let app: FastifyInstance;
  let routes: string[];

  beforeAll(async () => {
    ({ app, routes } = await buildAppWithRouteList());
  });

  afterAll(async () => {
    await app.close();
  });

  it("every registered route has a response contract", () => {
    const contract = new Set(Object.keys(apiContract));
    expect(routes.length).toBeGreaterThan(100);
    const missing = routes.filter((key) => !contract.has(key));
    expect(missing).toEqual([]);
  });

  it("every contract entry is a registered route", () => {
    const registered = new Set(routes);
    const stale = Object.keys(apiContract).filter((key) => !registered.has(key));
    expect(stale).toEqual([]);
  });
});

describe("contract matching", () => {
  it("prefers a static segment over a param", () => {
    expect(matchRoute("GET", "/api/households/export")).toBe("GET /api/households/export");
    expect(matchRoute("GET", "/api/households/abc")).toBe("GET /api/households/:id");
  });

  it("ignores the query string and a trailing slash", () => {
    expect(matchRoute("get", "/api/waterfall/?x=1")).toBe("GET /api/waterfall");
  });

  it("reports a body that does not match the route's schema", () => {
    const violation = contractViolation("GET", "/api/auth/csrf-token", 200, '{"token":"x"}');
    expect(violation).toContain("does not match GET /api/auth/csrf-token");
  });

  it("reports a body on a 204 route and a 2xx from an unknown route", () => {
    expect(contractViolation("POST", "/api/auth/logout", 200, "{}")).not.toBeNull();
    expect(contractViolation("GET", "/api/nope", 200, "{}")).toContain("no response contract");
  });

  it("checks error bodies against the error envelope", () => {
    const ok = '{"error":{"code":"NOT_FOUND","message":"Not found","statusCode":404}}';
    expect(contractViolation("GET", "/api/nope", 404, ok)).toBeNull();
    expect(contractViolation("GET", "/api/nope", 404, '{"message":"x"}')).not.toBeNull();
  });
});
