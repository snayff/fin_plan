import { describe, it, expect, mock, beforeEach } from "bun:test";
import { NotFoundError } from "../utils/errors";
import {
  authMiddleware,
  itRejects,
  itRequiresAuth,
  mockAuthModule,
  serviceMock,
  useRouteApp,
} from "../test/helpers/route-kit";

const mockInvite = {
  householdId: "household-1",
  email: null,
  household: { id: "household-1", name: "Smith Family" },
};

const householdService = serviceMock({
  validateInviteToken: mockInvite,
  acceptInvite: {
    user: { id: "user-1", name: "Alice", email: "alice@example.com" },
    accessToken: "access-token",
    refreshToken: "refresh-token",
  },
  joinViaInvite: { id: "household-1", name: "Smith Family" },
});
const audit = serviceMock({
  auditEvent: undefined,
  actorFields: (ctx: object) => ctx,
  computeDiff: () => [],
});
mock.module("../services/household.service", () => ({ householdService }));
mock.module("../services/audit.service", () => audit);
mockAuthModule();

import { inviteRoutes } from "./invite";

const api = useRouteApp(inviteRoutes, "/api/auth", {
  mocks: [householdService, audit],
  auth: { name: "Alice", email: "alice@example.com" },
});

beforeEach(() => {
  authMiddleware.mockImplementation(async () => {
    throw new Error("invite routes must not use household-scoped auth");
  });
});

describe("GET /api/auth/invite/:token", () => {
  it("returns household info for a valid token", async () => {
    const res = await api.get("/api/auth/invite/valid-token", { auth: false });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      householdId: "household-1",
      householdName: "Smith Family",
      emailRequired: false,
      maskedInvitedEmail: null,
    });
  });

  it("returns masked invite email when token is email-bound", async () => {
    householdService.validateInviteToken.mockResolvedValue({
      ...mockInvite,
      email: "alice@example.com",
    });

    const res = await api.get("/api/auth/invite/valid-token", { auth: false });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      emailRequired: true,
      maskedInvitedEmail: "a****@example.com",
    });
  });

  it("returns 404 when the token does not exist", async () => {
    householdService.validateInviteToken.mockRejectedValue(new NotFoundError("Invite not found"));
    const res = await api.get("/api/auth/invite/bad-token", { auth: false });
    expect(res.statusCode).toBe(404);
  });

  // '$' is outside the allowed [a-zA-Z0-9._-] set and the segment is short
  // enough to pass Fastify's router (default maxParamLength), so it reaches
  // and is rejected by the Zod param schema.
  itRejects(api, 400, [
    {
      method: "GET",
      url: "/api/auth/invite/bad%24token",
      name: "disallowed characters (#SEC-6)",
      notCalled: [householdService.validateInviteToken],
    },
  ]);
});

describe("POST /api/auth/invite/:token/accept", () => {
  const url = "/api/auth/invite/valid-token/accept";
  const validBody = { name: "Alice Smith", email: "alice@example.com", password: "Str0ng!Pass123" };

  it("creates user and returns 201 with user and accessToken", async () => {
    const res = await api.post(url, validBody, { headers: await api.csrfHeaders(), auth: false });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.accessToken).toBe("access-token");
    expect(body.user.id).toBe("user-1");
    expect(body.refreshToken).toBeUndefined();
  });

  it("sets a persistent refresh cookie and audits the new account like register", async () => {
    const res = await api.post(url, validBody, {
      headers: { ...(await api.csrfHeaders()), "user-agent": "agent" },
      auth: false,
    });
    const setCookie = ([] as string[]).concat(res.headers["set-cookie"] as string[]);
    expect(setCookie.find((c) => c.startsWith("refreshToken="))).toContain("Max-Age=");
    expect(householdService.acceptInvite).toHaveBeenCalledWith(
      "valid-token",
      validBody,
      expect.objectContaining({ userAgent: "agent" })
    );
    expect(audit.auditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "REGISTER", userId: "user-1", resource: "user" })
    );
  });

  itRejects(api, 403, [
    {
      method: "POST",
      url,
      payload: validBody,
      name: "no CSRF token",
      notCalled: [householdService.acceptInvite],
    },
  ]);

  it("returns 400 when body fails Zod schema validation", async () => {
    const res = await api.post(
      url,
      { name: "A", email: "not-an-email", password: "short" },
      { headers: await api.csrfHeaders(), auth: false }
    );
    expect(res.statusCode).toBe(400);
  });
});

describe("POST /api/auth/invite/:token/join", () => {
  it("joins household for authenticated user and returns household", async () => {
    const res = await api.post("/api/auth/invite/valid-token/join");
    expect(res.statusCode).toBe(200);
    expect(res.json().id).toBe("household-1");
    // User-scoped auth; the service builds the audit context for the invited household.
    expect(householdService.joinViaInvite).toHaveBeenCalledWith(
      "valid-token",
      "user-1",
      expect.objectContaining({ actorId: "user-1", actorName: "Alice" })
    );
  });

  itRequiresAuth(api, [{ method: "POST", url: "/api/auth/invite/valid-token/join" }]);
});
