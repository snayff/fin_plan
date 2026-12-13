import { describe, it, expect } from "bun:test";
import type { FastifyRequest } from "fastify";
import { actorCtx } from "../lib/actor-ctx";
import { AuthenticationError } from "../utils/errors";

/**
 * actorCtx() maps an authenticated request onto the audit service's ActorCtx
 * (householdId, user.userId -> actorId, user.name -> actorName, ip, user-agent)
 * and throws AuthenticationError when the auth context is missing.
 */

const user = { userId: "user-1", email: "jane@example.com", name: "Jane Smith", role: "OWNER" };

const makeRequest = (init: {
  user?: typeof user;
  householdId?: string;
  ip?: string;
  ua?: string;
}) =>
  ({
    user: init.user,
    householdId: init.householdId,
    ip: init.ip,
    headers: init.ua === undefined ? {} : { "user-agent": init.ua },
  }) as unknown as FastifyRequest;

describe("actorCtx", () => {
  it("maps an authenticated request onto the full ActorCtx shape", () => {
    expect(
      actorCtx(makeRequest({ user, householdId: "hh-1", ip: "203.0.113.7", ua: "Mozilla/5.0" }))
    ).toEqual({
      householdId: "hh-1",
      actorId: "user-1",
      actorName: "Jane Smith",
      ipAddress: "203.0.113.7",
      userAgent: "Mozilla/5.0",
    });
  });

  it("passes a missing ip and user-agent through as undefined", () => {
    const ctx = actorCtx(makeRequest({ user, householdId: "hh-2" }));
    expect(ctx).toMatchObject({ actorId: "user-1", householdId: "hh-2" });
    expect(ctx.ipAddress).toBeUndefined();
    expect(ctx.userAgent).toBeUndefined();
  });

  it.each([
    ["user", { householdId: "hh-1" }],
    ["householdId", { user }],
  ])("throws AuthenticationError when %s is missing", (_label, init) => {
    expect(() => actorCtx(makeRequest({ ...init, ua: "ua" }))).toThrow(AuthenticationError);
  });
});
