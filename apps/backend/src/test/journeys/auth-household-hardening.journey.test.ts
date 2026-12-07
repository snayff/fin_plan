import { describe, it, expect, beforeAll, afterAll, beforeEach } from "bun:test";
import { buildApp } from "../../app";
import { enforceContract } from "../helpers/contract";
import { truncateAllTables } from "../helpers/test-db";
import { prisma } from "../../config/database";
import type { FastifyInstance } from "fastify";

/**
 * End-to-end checks for the auth and household request path, run against a
 * real database: user-scoped routes with no active household, household-id
 * handling on /households/:id routes, generic auth responses, and invite
 * session issuance.
 */
describe("Auth and household request handling", () => {
  let app: FastifyInstance;
  const PASSWORD = "SecurePass123!";
  // Each test gets its own client IP so per-IP auth rate limits never carry over.
  let testIndex = 0;
  let remoteAddress = "10.0.0.1";

  beforeAll(async () => {
    app = await buildApp();
    enforceContract(app);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await truncateAllTables();
    testIndex += 1;
    remoteAddress = `10.0.${Math.floor(testIndex / 250)}.${(testIndex % 250) + 1}`;
  });

  // ─── Helpers ─────────────────────────────────────────────────────────────

  async function getCsrf(): Promise<{ cookie: string; token: string }> {
    const res = await app.inject({ method: "GET", url: "/api/auth/csrf-token", remoteAddress });
    const raw = res.headers["set-cookie"];
    const cookies = Array.isArray(raw) ? raw : [raw];
    const csrfCookie = cookies.find((c) => c?.startsWith("_csrf="))!;
    return { cookie: csrfCookie.split(";")[0]!, token: JSON.parse(res.body).csrfToken };
  }

  function refreshCookieFrom(res: { headers: Record<string, unknown> }): string | undefined {
    const raw = res.headers["set-cookie"];
    const cookies = (Array.isArray(raw) ? raw : [raw]) as Array<string | undefined>;
    return cookies.find((c) => c?.startsWith("refreshToken="))?.split(";")[0];
  }

  async function post(
    url: string,
    opts: { token?: string; payload?: unknown; cookie?: string; method?: "POST" | "DELETE" } = {}
  ) {
    const csrf = await getCsrf();
    return app.inject({
      remoteAddress,
      method: opts.method ?? "POST",
      url,
      headers: {
        ...(opts.payload !== undefined ? { "content-type": "application/json" } : {}),
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
        "x-csrf-token": csrf.token,
        cookie: [csrf.cookie, opts.cookie].filter(Boolean).join("; "),
      },
      ...(opts.payload !== undefined ? { payload: opts.payload as object } : {}),
    });
  }

  function get(url: string, token: string) {
    return app.inject({
      method: "GET",
      url,
      remoteAddress,
      headers: { authorization: `Bearer ${token}` },
    });
  }

  async function register(email: string, name: string) {
    const res = await post("/api/auth/register", { payload: { email, password: PASSWORD, name } });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    return {
      token: body.accessToken as string,
      userId: body.user.id as string,
      refreshCookie: refreshCookieFrom(res),
    };
  }

  async function createHousehold(token: string, name: string) {
    const res = await post("/api/households", { token, payload: { name } });
    expect(res.statusCode).toBe(201);
    return res.json().id as string;
  }

  async function invite(token: string, householdId: string, email: string, name: string) {
    const res = await post(`/api/households/${householdId}/invite`, {
      token,
      payload: { email, name },
    });
    expect(res.statusCode).toBe(201);
    return res.json().token as string;
  }

  async function me(token: string) {
    const res = await get("/api/auth/me", token);
    expect(res.statusCode).toBe(200);
    return res.json() as { id: string; activeHouseholdId: string | null };
  }

  // ─── No active household ─────────────────────────────────────────────────

  describe("user with no active household", () => {
    it("can log out, and logout revokes the refresh token", async () => {
      const user = await register("nohh@test.com", "No Household");

      const logout = await post("/api/auth/logout", { token: user.token });
      expect(logout.statusCode).toBe(204);

      const refresh = await post("/api/auth/refresh", { cookie: user.refreshCookie });
      expect(refresh.statusCode).toBe(401);
    });

    it("can list and revoke sessions and change password", async () => {
      const user = await register("nohh2@test.com", "No Household");

      expect((await get("/api/auth/sessions", user.token)).statusCode).toBe(200);
      expect(
        (await post("/api/auth/sessions", { token: user.token, method: "DELETE" })).statusCode
      ).toBe(200);

      const second = await post("/api/auth/login", {
        payload: { email: "nohh2@test.com", password: PASSWORD },
      });
      const change = await post("/api/auth/change-password", {
        token: second.json().accessToken,
        payload: { currentPassword: PASSWORD, newPassword: "AnotherPass456!" },
      });
      expect(change.statusCode).toBe(204);
    });

    it("can join a household via invite", async () => {
      const owner = await register("owner@test.com", "Owner");
      const hh = await createHousehold(owner.token, "Owner Household");
      const inviteToken = await invite(owner.token, hh, "joiner@test.com", "Joiner");

      const joiner = await register("joiner@test.com", "Joiner");
      const join = await post(`/api/auth/invite/${inviteToken}/join`, { token: joiner.token });
      expect(join.statusCode).toBe(200);
      expect((await me(joiner.token)).activeHouseholdId).toBe(hh);

      // The join is audited under the invited household.
      const audit = await prisma.auditLog.findFirst({
        where: { action: "JOIN_VIA_INVITE", actorId: joiner.userId },
      });
      expect(audit?.householdId).toBe(hh);
    });

    it("gets a clean 401 (no crash) on household-scoped routes", async () => {
      const user = await register("nohh3@test.com", "No Household");
      const res = await get("/api/waterfall", user.token);
      expect(res.statusCode).toBe(401);
    });

    it("is repaired to a remaining membership when the active household is deleted", async () => {
      const owner = await register("multi@test.com", "Multi");
      const first = await createHousehold(owner.token, "First");
      const second = await createHousehold(owner.token, "Second");
      expect((await me(owner.token)).activeHouseholdId).toBe(second);

      const del = await post(`/api/households/${second}`, { token: owner.token, method: "DELETE" });
      expect(del.statusCode).toBe(204);

      // The deleting user lands on their remaining household, not a dead end.
      expect((await me(owner.token)).activeHouseholdId).toBe(first);
      expect((await get("/api/households/" + first, owner.token)).statusCode).toBe(200);
    });

    it("repairs other members of a deleted household who belong elsewhere", async () => {
      const owner = await register("o@test.com", "Owner");
      const shared = await createHousehold(owner.token, "Shared");

      const member = await register("m@test.com", "Member");
      const own = await createHousehold(member.token, "Member Own");
      const inviteToken = await invite(owner.token, shared, "m@test.com", "Member");
      expect(
        (await post(`/api/auth/invite/${inviteToken}/join`, { token: member.token })).statusCode
      ).toBe(200);
      expect((await me(member.token)).activeHouseholdId).toBe(shared);

      await post(`/api/households/${shared}`, { token: owner.token, method: "DELETE" });

      expect((await me(member.token)).activeHouseholdId).toBe(own);
    });

    it("recovers a legacy null pointer when the user still has a membership", async () => {
      const user = await register("legacy@test.com", "Legacy");
      const hh = await createHousehold(user.token, "Legacy Household");
      await prisma.user.update({ where: { id: user.userId }, data: { activeHouseholdId: null } });

      expect((await me(user.token)).activeHouseholdId).toBe(hh);
      expect((await post("/api/auth/logout", { token: user.token })).statusCode).toBe(204);
    });
  });

  // ─── /households/:id handling ────────────────────────────────────────────

  describe("/households/:id handling", () => {
    it("DELETE of a non-active household id returns 404 and deletes nothing", async () => {
      const owner = await register("del@test.com", "Deleter");
      const first = await createHousehold(owner.token, "First");
      const active = await createHousehold(owner.token, "Active");

      const res = await post(`/api/households/${first}`, { token: owner.token, method: "DELETE" });
      expect(res.statusCode).toBe(404);

      expect(await prisma.household.count({ where: { id: { in: [first, active] } } })).toBe(2);
      expect((await me(owner.token)).activeHouseholdId).toBe(active);
    });

    it("returns 404 for another household's details, invite, switch, leave and rename", async () => {
      const a = await register("a@test.com", "A");
      await createHousehold(a.token, "A Household");
      const b = await register("b@test.com", "B");
      const bHousehold = await createHousehold(b.token, "B Household");

      expect((await get(`/api/households/${bHousehold}`, a.token)).statusCode).toBe(404);
      expect(
        (
          await post(`/api/households/${bHousehold}/invite`, {
            token: a.token,
            payload: { email: "x@test.com", name: "X" },
          })
        ).statusCode
      ).toBe(404);
      expect(
        (await post(`/api/households/${bHousehold}/switch`, { token: a.token })).statusCode
      ).toBe(404);
      expect(
        (await post(`/api/households/${bHousehold}/leave`, { token: a.token, method: "DELETE" }))
          .statusCode
      ).toBe(404);
      const rename = await app.inject({
        remoteAddress,
        method: "PATCH",
        url: `/api/households/${bHousehold}`,
        headers: { authorization: `Bearer ${a.token}`, "content-type": "application/json" },
        payload: { name: "Hijacked" },
      });
      expect(rename.statusCode).toBe(404);
      expect((await prisma.household.findUnique({ where: { id: bHousehold } }))?.name).toBe(
        "B Household"
      );
    });

    it("returns 404 (not 403) for a role change aimed at another household", async () => {
      const a = await register("ra@test.com", "A");
      await createHousehold(a.token, "A Household");
      const b = await register("rb@test.com", "B");
      const bHousehold = await createHousehold(b.token, "B Household");

      const res = await app.inject({
        remoteAddress,
        method: "PATCH",
        url: `/api/households/${bHousehold}/members/${b.userId}/role`,
        headers: { authorization: `Bearer ${a.token}`, "content-type": "application/json" },
        payload: { role: "admin" },
      });
      expect(res.statusCode).toBe(404);
    });

    it("renames and leaves a non-active household the caller belongs to, audited there", async () => {
      const owner = await register("ro@test.com", "Owner");
      const shared = await createHousehold(owner.token, "Shared");
      const member = await register("rm@test.com", "Member");
      const inviteToken = await invite(owner.token, shared, "rm@test.com", "Member");
      await post(`/api/auth/invite/${inviteToken}/join`, { token: member.token });
      // Make the shared household non-active for the owner.
      const ownerOther = await createHousehold(owner.token, "Owner Other");
      expect((await me(owner.token)).activeHouseholdId).toBe(ownerOther);

      const rename = await app.inject({
        remoteAddress,
        method: "PATCH",
        url: `/api/households/${shared}`,
        headers: { authorization: `Bearer ${owner.token}`, "content-type": "application/json" },
        payload: { name: "Renamed" },
      });
      expect(rename.statusCode).toBe(200);
      const renameAudit = await prisma.auditLog.findFirst({
        where: { action: "UPDATE_HOUSEHOLD", resourceId: shared },
      });
      expect(renameAudit?.householdId).toBe(shared);

      // Member leaves the shared household after switching away from it.
      const memberOwn = await createHousehold(member.token, "Member Own");
      expect((await me(member.token)).activeHouseholdId).toBe(memberOwn);
      const leave = await post(`/api/households/${shared}/leave`, {
        token: member.token,
        method: "DELETE",
      });
      expect(leave.statusCode).toBe(204);
      const leaveAudit = await prisma.auditLog.findFirst({
        where: { action: "LEAVE_HOUSEHOLD", actorId: member.userId },
      });
      expect(leaveAudit?.householdId).toBe(shared);
    });
  });

  // ─── Generic auth responses ──────────────────────────────────────────────

  describe("account existence is not revealed", () => {
    it("register with an existing email gives a generic non-409 failure", async () => {
      await register("taken@test.com", "Taken");
      const res = await post("/api/auth/register", {
        payload: { email: "taken@test.com", password: PASSWORD, name: "Again" },
      });
      expect(res.statusCode).not.toBe(409);
      expect(res.statusCode).toBe(400);
      expect(res.json().error.message).toBe("Registration failed");
    });

    it("forgot-password audits the request whether or not the account exists", async () => {
      await register("exists@test.com", "Exists");
      const r1 = await post("/api/auth/forgot-password", {
        payload: { email: "exists@test.com" },
      });
      const r2 = await post("/api/auth/forgot-password", {
        payload: { email: "nobody@test.com" },
      });
      expect(r1.statusCode).toBe(204);
      expect(r2.statusCode).toBe(204);
      expect(r1.body).toBe(r2.body);
      expect(await prisma.auditLog.count({ where: { action: "PASSWORD_RESET_REQUEST" } })).toBe(2);
    });

    it("invite accept with an existing account's email gives a generic non-409 failure", async () => {
      const owner = await register("io@test.com", "Owner");
      const hh = await createHousehold(owner.token, "Owner Household");
      await register("already@test.com", "Already");
      const inviteToken = await invite(owner.token, hh, "already@test.com", "Already");

      const res = await post(`/api/auth/invite/${inviteToken}/accept`, {
        payload: { name: "Already", email: "already@test.com", password: PASSWORD },
      });
      expect(res.statusCode).not.toBe(409);
      expect(res.statusCode).toBe(400);
      expect(res.json().error.message).not.toMatch(/exist/i);
    });
  });

  // ─── Invite session issuance ─────────────────────────────────────────────

  describe("invite accept issues a session like login", () => {
    it("stores the session as remembered with request metadata, audits and sanitises", async () => {
      const owner = await register("so@test.com", "Owner");
      const hh = await createHousehold(owner.token, "Owner Household");
      const inviteToken = await invite(owner.token, hh, "new@test.com", "Newcomer");

      const csrf = await getCsrf();
      const res = await app.inject({
        remoteAddress,
        method: "POST",
        url: `/api/auth/invite/${inviteToken}/accept`,
        headers: {
          "content-type": "application/json",
          "user-agent": "journey-agent",
          "x-csrf-token": csrf.token,
          cookie: csrf.cookie,
        },
        payload: { name: "Newcomer", email: "new@test.com", password: PASSWORD },
      });
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.accessToken).toBeString();
      expect(body.user.twoFactorSecret).toBeUndefined();
      expect(body.user.twoFactorEnabled).toBeUndefined();
      expect(body.user.passwordHash).toBeUndefined();
      expect(refreshCookieFrom(res)).toBeDefined();

      const session = await prisma.refreshToken.findFirst({ where: { userId: body.user.id } });
      expect(session?.rememberMe).toBe(true);
      expect(session?.userAgent).toBe("journey-agent");

      const registerAudit = await prisma.auditLog.findFirst({
        where: { action: "REGISTER", userId: body.user.id },
      });
      expect(registerAudit).not.toBeNull();
    });

    it("requires a CSRF token", async () => {
      const owner = await register("co@test.com", "Owner");
      const hh = await createHousehold(owner.token, "Owner Household");
      const inviteToken = await invite(owner.token, hh, "csrf@test.com", "Csrf");

      const res = await app.inject({
        remoteAddress,
        method: "POST",
        url: `/api/auth/invite/${inviteToken}/accept`,
        headers: { "content-type": "application/json" },
        payload: { name: "Csrf", email: "csrf@test.com", password: PASSWORD },
      });
      expect(res.statusCode).toBe(403);
    });
  });
});
