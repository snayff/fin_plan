// apps/frontend/src/test/msw/handlers.test.ts
//
// The default handlers and their fixtures follow the shared API contract, and
// `mockRoute` refuses a body that does not.
import { describe, it, expect } from "bun:test";
import { apiContract } from "@finplan/shared";
import { handlers } from "./handlers";
import { API_BASE, mockRoute, mockError, parseFor } from "./contract";
import * as fixtures from "./fixtures";
import { server, mswProblems } from "./server";

describe("default MSW handlers", () => {
  it("serve only routes the API contract defines", () => {
    const keys = new Set(Object.keys(apiContract));
    for (const handler of handlers) {
      const { method, path } = handler.info as { method: string; path: string };
      const key = `${method} ${String(path).replace(API_BASE, "")}`;
      expect(keys.has(key)).toBe(true);
    }
  });

  it("serve no route twice", () => {
    const seen = handlers.map((h) => h.info.header);
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("never include secret fields in a fixture", () => {
    const secret = /passwordHash|twoFactor|tokenHash|refreshToken/;
    expect(JSON.stringify(fixtures)).not.toMatch(secret);
  });
});

describe("mockRoute", () => {
  it("rejects a body that does not match the route's schema", () => {
    expect(() =>
      parseFor("GET /api/auth/me", { ...fixtures.userFixture, passwordHash: "x" } as never)
    ).toThrow(/does not match the API contract/);
  });

  it("serves a validated body", async () => {
    server.use(mockRoute("GET /api/households/:id", fixtures.householdDetailFixture));
    const res = await fetch(`${API_BASE}/api/households/household-1`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(fixtures.householdDetailFixture);
  });

  it("answers a no-content route with 204 and no body", async () => {
    server.use(mockRoute("DELETE /api/households/:id", undefined));
    const res = await fetch(`${API_BASE}/api/households/household-1`, { method: "DELETE" });
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
  });

  it("fails the request when a body function returns a drifted shape", async () => {
    server.use(mockRoute("GET /api/settings", () => ({ id: "s" }) as never));
    const res = await fetch(`${API_BASE}/api/settings`);
    expect(res.status).toBe(500);
    // Expected here; setup.ts would otherwise fail this test for it.
    expect(mswProblems.splice(0).join()).toMatch(/does not match the API contract/);
  });

  it("mockError serves the shared error shape", async () => {
    server.use(mockError("GET /api/settings", 403, "Forbidden", "FORBIDDEN"));
    const res = await fetch(`${API_BASE}/api/settings`);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: { code: "FORBIDDEN", message: "Forbidden" } });
  });
});
