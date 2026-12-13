import { describe, it, expect } from "bun:test";
import { server } from "../test/msw/server";
import { mockError, mockRoute } from "../test/msw/contract";
import { householdFixture, userFixture } from "../test/msw/fixtures";
import { api, routeUrl } from "./api";
import { NO_SESSION, refreshToken } from "./session";

describe("routeUrl", () => {
  it("returns a path without params unchanged", () => {
    expect(routeUrl("/api/households")).toBe("/api/households");
  });

  it("substitutes every path param and encodes it", () => {
    expect(routeUrl("/api/households/:id/members/:memberId", { id: "h 1", memberId: 7 })).toBe(
      "/api/households/h%201/members/7"
    );
    expect(routeUrl("/api/auth/invite/:token", { token: "a/b?c" })).toBe(
      "/api/auth/invite/a%2Fb%3Fc"
    );
  });

  it("appends the query, encoded", () => {
    expect(routeUrl("/api/search", {}, { q: "rent & bills", limit: 5 })).toBe(
      "/api/search?q=rent+%26+bills&limit=5"
    );
  });

  it("drops undefined, null and empty query values", () => {
    expect(routeUrl("/api/audit-log", {}, { a: undefined, b: null, c: "", d: 0, e: false })).toBe(
      "/api/audit-log?d=0&e=false"
    );
    expect(routeUrl("/api/audit-log", {}, { a: undefined })).toBe("/api/audit-log");
  });

  it("throws when a path param is missing", () => {
    expect(() => routeUrl("/api/households/:id", {})).toThrow(
      'Missing path param "id" for /api/households/:id'
    );
  });
});

describe("api()", () => {
  it("GETs the route and returns its body", async () => {
    const user = await api("GET /api/auth/me");
    expect(user).toEqual(userFixture);
  });

  it("sends the method, filled-in URL, JSON body and token", async () => {
    let seen: { method: string; url: string; body: unknown; auth: string | null } | undefined;
    server.use(
      mockRoute("PATCH /api/households/:id", async ({ request }) => {
        seen = {
          method: request.method,
          url: request.url,
          body: await request.json(),
          auth: request.headers.get("Authorization"),
        };
        return householdFixture;
      })
    );

    const result = await api("PATCH /api/households/:id", {
      params: { id: "hh-1" },
      body: { name: "Renamed" },
      token: "tok-1",
    });

    expect(seen).toEqual({
      method: "PATCH",
      url: "http://localhost:3001/api/households/hh-1",
      body: { name: "Renamed" },
      auth: "Bearer tok-1",
    });
    expect(result.id).toBe(householdFixture.id);
  });

  it("puts the query on the URL", async () => {
    let url = "";
    server.use(
      mockRoute("GET /api/search", ({ request }) => {
        url = request.url;
        return { results: [] };
      })
    );
    await api("GET /api/search", { query: { q: "rent" } });
    expect(new URL(url).searchParams.get("q")).toBe("rent");
  });

  it("resolves undefined for a 204 route", async () => {
    server.use(mockRoute("POST /api/households/:id/switch", undefined));
    await expect(
      api("POST /api/households/:id/switch", { params: { id: "hh-1" } })
    ).resolves.toBeUndefined();
  });

  it("rejects with the status and message of an error answer", async () => {
    server.use(mockError("POST /api/auth/forgot-password", 400, "Invalid email"));
    await expect(
      api("POST /api/auth/forgot-password", { body: { email: "nope" } })
    ).rejects.toMatchObject({ statusCode: 400, message: "Invalid email" });
  });
});

describe("refreshToken", () => {
  it("posts {} and returns the session", async () => {
    let body: unknown;
    server.use(
      mockRoute("POST /api/auth/refresh", async ({ request }) => {
        body = await request.json();
        return { accessToken: "new-access-token", user: userFixture };
      })
    );
    const session = await refreshToken();
    expect(body).toEqual({});
    expect(session.accessToken).toBe("new-access-token");
  });

  it("rejects with NO_SESSION when there is no session to resume (204)", async () => {
    server.use(mockRoute("POST /api/auth/refresh", undefined));
    await expect(refreshToken()).rejects.toMatchObject({ code: NO_SESSION, statusCode: 204 });
  });

  it("rejects with the status of a failed refresh", async () => {
    server.use(mockError("POST /api/auth/refresh", 401, "Refresh token expired"));
    await expect(refreshToken()).rejects.toMatchObject({ statusCode: 401 });
  });
});
