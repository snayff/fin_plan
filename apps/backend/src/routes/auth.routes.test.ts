import { describe, it, expect, mock, beforeEach } from "bun:test";
import { AuthenticationError, ValidationError } from "../utils/errors";
import {
  authMiddleware,
  itRejects,
  itRequiresAuth,
  mockAuthModule,
  serviceMock,
  useRouteApp,
  userOnlyAuth,
} from "../test/helpers/route-kit";

const mockAuthResponse = {
  user: { id: "user-1", email: "test@test.com", name: "Test User" },
  accessToken: "access-token",
  refreshToken: "refresh-token",
};
const mockRefreshResponse = {
  accessToken: "new-token",
  refreshToken: "rotated-refresh-token",
  rememberMe: true,
  expiresAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
  sessionExpiresAt: new Date(Date.now() + 25 * 24 * 60 * 60 * 1000),
  userId: "user-1",
  user: { id: "user-1", email: "test@test.com", name: "Test User" },
};

const authService = serviceMock({
  register: mockAuthResponse,
  login: mockAuthResponse,
  findUserById: null,
  findUserByEmail: null,
  refreshAccessToken: mockRefreshResponse,
  revokeAllUserTokens: undefined,
  updateUserName: undefined,
  changePassword: undefined,
  createPasswordResetToken: null,
  resetPassword: "user-1",
});
const mailer = serviceMock({ sendPasswordResetEmail: undefined });
const tokens = serviceMock({ blacklistToken: undefined });
const audit = serviceMock({
  auditEvent: undefined,
  actorFields: (ctx: object) => ctx,
  computeDiff: () => [],
});
mock.module("../services/auth.service", () => ({ ...authService, authService }));
mock.module("../utils/mailer", () => mailer);
mock.module("../utils/tokenBlacklist", () => tokens);
mock.module("../services/audit.service", () => audit);
mockAuthModule();

import { authRoutes } from "./auth.routes";

const api = useRouteApp(authRoutes, "/api/auth", {
  mocks: [authService, mailer, tokens, audit],
  csrfUrl: "/api/auth/csrf-token",
});

/**
 * POST to a CSRF-protected route with a valid token and its secret cookie.
 * login/register/change-password/reset-password all enforce CSRF (SEC-5).
 * The bearer token goes only where `auth` is set.
 */
async function postWithCsrf(
  url: string,
  opts: { payload?: unknown; auth?: boolean; extraCookies?: string } = {}
) {
  const headers = await api.csrfHeaders(opts.extraCookies);
  return api.post(url, opts.payload ?? {}, { headers, auth: opts.auth ?? false });
}

/** POST /refresh with the given CSRF header value, cookies and body. */
async function refresh(opts: { token?: string; cookie?: string; payload?: object } = {}) {
  const csrf = await api.csrf("refreshToken=valid-refresh-token");
  return api.post("/api/auth/refresh", opts.payload ?? {}, {
    headers: { "x-csrf-token": opts.token ?? csrf.token, cookie: opts.cookie ?? csrf.cookie },
    auth: false,
  });
}

const refreshCookie = (res: { cookies: Array<{ name: string }> }) =>
  res.cookies.find((c) => c.name === "refreshToken") as
    { value: string; httpOnly?: boolean; maxAge?: number } | undefined;

const auditCalls = (action: string) =>
  (audit.auditEvent.mock.calls as any[]).filter((c) => c[0]?.action === action).map((c) => c[0]);

const registerBody = { email: "test@test.com", password: "password123456", name: "Test User" };
const loginBody = { email: "test@test.com", password: "password123456" };
const passwordBody = { currentPassword: "old-password-1", newPassword: "brand-new-password-1" };

// ─── CSRF (SEC-5) ─────────────────────────────────────────────────────────────

describe("CSRF protection", () => {
  // No token at all: rejected before the handler runs.
  itRejects(api, 403, [
    {
      method: "POST",
      url: "/api/auth/register",
      payload: registerBody,
      notCalled: [authService.register],
    },
    { method: "POST", url: "/api/auth/login", payload: loginBody, notCalled: [authService.login] },
    {
      method: "POST",
      url: "/api/auth/change-password",
      payload: passwordBody,
      notCalled: [authService.changePassword],
    },
    { method: "POST", url: "/api/auth/forgot-password", payload: { email: "user@test.com" } },
    {
      method: "POST",
      url: "/api/auth/reset-password",
      payload: { token: "valid-token", newPassword: "brand-new-password-1" },
    },
    { method: "POST", url: "/api/auth/logout" },
  ]);

  it.each([
    ["/api/auth/register", registerBody, "register"],
    ["/api/auth/login", loginBody, "login"],
  ] as const)(
    "POST %s returns 403 when the token does not match the secret cookie",
    async (url, payload, fn) => {
      const { cookie } = await api.csrf();
      const res = await api.post(url, payload, {
        headers: { "x-csrf-token": "forged-token", cookie },
        auth: false,
      });
      expect(res.statusCode).toBe(403);
      expect(authService[fn]).not.toHaveBeenCalled();
    }
  );

  it.each([
    ["missing", { cookie: undefined }],
    ["forged", { token: "forged-token" }],
    ["empty-string (no rotation side effect)", { token: "" }],
    // A valid token without its _csrf secret cookie cannot be verified.
    ["header-only (secret cookie absent)", { cookie: "refreshToken=valid-refresh-token" }],
  ] as const)("POST /refresh returns 403 for a %s CSRF token", async (_, opts) => {
    const res =
      "token" in opts || opts.cookie
        ? await refresh(opts)
        : await api.post(
            "/api/auth/refresh",
            {},
            {
              cookies: { refreshToken: "valid-refresh-token" },
              auth: false,
            }
          );
    expect(res.statusCode).toBe(403);
    expect(authService.refreshAccessToken).not.toHaveBeenCalled();
  });

  it("accepts the CSRF header regardless of its name casing", async () => {
    const csrf = await api.csrf("refreshToken=valid-refresh-token");
    const res = await api.post(
      "/api/auth/refresh",
      {},
      {
        headers: { "X-CSRF-Token": csrf.token, cookie: csrf.cookie },
        auth: false,
      }
    );
    expect(res.statusCode).toBe(200);
    expect(authService.refreshAccessToken).toHaveBeenCalled();
  });

  it("POST /logout returns 403 when the CSRF secret cookie is absent (header only)", async () => {
    const { token } = await api.csrf();
    const res = await api.post("/api/auth/logout", undefined, {
      headers: { "x-csrf-token": token },
    });
    expect(res.statusCode).toBe(403);
  });
});

// ─── Register / login ─────────────────────────────────────────────────────────

describe.each([
  ["register", registerBody, 201],
  ["login", loginBody, 200],
] as const)("POST /api/auth/%s", (route, body, status) => {
  it(`returns ${status} with the access token and user`, async () => {
    const res = await postWithCsrf(`/api/auth/${route}`, { payload: body });
    expect(res.statusCode).toBe(status);
    expect(res.json().accessToken).toBe("access-token");
    expect(res.json().user.email).toBe("test@test.com");
    // The refresh token travels only in its httpOnly cookie.
    expect(res.json().refreshToken).toBeUndefined();
    expect(refreshCookie(res)?.httpOnly).toBe(true);
  });
});

describe("POST /api/auth/register validation", () => {
  it.each([
    ["invalid email", { ...registerBody, email: "not-an-email" }],
    ["short password", { ...registerBody, password: "short" }],
    ["missing name", { email: "test@test.com", password: "password123456" }],
    ["over-long password (> 128 chars)", { ...registerBody, password: "a".repeat(129) }],
  ])("returns 400 for %s", async (_, payload) => {
    const res = await postWithCsrf("/api/auth/register", { payload });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
  });
});

describe("POST /api/auth/login", () => {
  it.each([
    ["missing email", { password: "password123456" }],
    ["missing password", { email: "test@test.com" }],
    ["over-long password (> 128 chars)", { email: "test@test.com", password: "a".repeat(129) }],
  ])("returns 400 for %s", async (_, payload) => {
    const res = await postWithCsrf("/api/auth/login", { payload });
    expect(res.statusCode).toBe(400);
  });

  it("sets a session refresh cookie by default and a persistent one when rememberMe=true", async () => {
    const session = await postWithCsrf("/api/auth/login", { payload: loginBody });
    expect(refreshCookie(session)!.maxAge).toBeUndefined();

    const remembered = await postWithCsrf("/api/auth/login", {
      payload: { ...loginBody, rememberMe: true },
    });
    expect(refreshCookie(remembered)!.maxAge).toBeDefined();
    expect(authService.login).toHaveBeenCalledWith(
      expect.objectContaining({ ...loginBody, rememberMe: true })
    );
  });

  describe("failed login", () => {
    beforeEach(() => {
      authService.login.mockRejectedValue(new AuthenticationError("Invalid credentials"));
    });
    const wrong = { email: "test@test.com", password: "wrongpassword1" };

    it("returns a generic 401 and attributes LOGIN_FAILED to an existing account", async () => {
      authService.findUserByEmail.mockResolvedValue({ id: "user-1", email: "test@test.com" });

      const res = await postWithCsrf("/api/auth/login", { payload: wrong });

      // Client response stays generic — attribution is audit-only
      expect(res.statusCode).toBe(401);
      expect(res.json().error).toMatchObject({
        code: "AUTH_ERROR",
        message: "Invalid credentials",
      });
      const [entry] = auditCalls("LOGIN_FAILED");
      expect(entry.userId).toBe("user-1");
      // The attempted email is never stored on the row.
      expect(entry.metadata).toBeUndefined();
      expect(JSON.stringify(entry)).not.toContain("test@test.com");
    });

    it("writes LOGIN_FAILED without userId when the email matches no account", async () => {
      const res = await postWithCsrf("/api/auth/login", {
        payload: { ...wrong, email: "nobody@test.com" },
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.message).toBe("Invalid credentials");
      const [entry] = auditCalls("LOGIN_FAILED");
      expect(entry).toBeDefined();
      expect(entry.userId).toBeUndefined();
    });
  });
});

// ─── Me ───────────────────────────────────────────────────────────────────────

describe("/api/auth/me", () => {
  itRequiresAuth(api, [{ method: "GET", url: "/api/auth/me" }]);

  it("GET returns 200 with user data when authenticated", async () => {
    const user = { id: "user-1", email: "test@test.com", name: "Test" };
    authService.findUserById.mockResolvedValue(user);
    const res = await api.get("/api/auth/me");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(user);
  });

  it("GET returns 404 when user not found", async () => {
    const res = await api.get("/api/auth/me");
    expect(res.statusCode).toBe(404);
  });

  it("PATCH returns 200 with the updated user and audits the before/after name", async () => {
    authService.findUserById.mockResolvedValueOnce({ id: "user-1", name: "Old Name" });
    authService.updateUserName.mockResolvedValue({
      id: "user-1",
      email: "test@test.com",
      name: "New Name",
    });

    const res = await api.patch("/api/auth/me", { name: "New Name" });

    expect(res.statusCode).toBe(200);
    expect(res.json().name).toBe("New Name");
    expect(authService.updateUserName).toHaveBeenCalledWith("user-1", "New Name");
    expect(audit.auditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-1",
        action: "UPDATE_PROFILE",
        resource: "user",
        resourceId: "user-1",
        metadata: { before: { name: "Old Name" }, after: { name: "New Name" } },
      })
    );
  });

  itRejects(api, 400, [
    { method: "PATCH", url: "/api/auth/me", payload: { name: "" }, name: "empty name" },
    { method: "PATCH", url: "/api/auth/me", payload: { name: "   " }, name: "whitespace name" },
  ]);

  // PATCH /me is guarded by userOnlyAuth (not authMiddleware).
  it("PATCH returns 401 when not authenticated", async () => {
    const res = await api.patch("/api/auth/me", { name: "New Name" }, { auth: false });
    expect(res.statusCode).toBe(401);
    expect(userOnlyAuth).toHaveBeenCalled();
  });
});

// ─── Refresh ──────────────────────────────────────────────────────────────────

describe("POST /api/auth/refresh", () => {
  it("returns 200 with a new access token and the user, from the cookie", async () => {
    const res = await refresh();

    expect(res.statusCode).toBe(200);
    expect(res.json().accessToken).toBe("new-token");
    // The user rides along so a cold start needs no separate GET /me.
    expect(res.json().user).toEqual(mockRefreshResponse.user);
    expect(res.json().refreshToken).toBeUndefined();
    expect(authService.refreshAccessToken).toHaveBeenCalledWith(
      "valid-refresh-token",
      expect.any(Object)
    );
    // rememberMe sessions keep a persistent cookie.
    expect(refreshCookie(res)!.maxAge).toBeDefined();
    expect(audit.auditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user-1", action: "TOKEN_REFRESH", resource: "session" })
    );
  });

  it.each([
    ["there is no refresh cookie", {}],
    ["the refresh token is only in the body (cookie only)", { refreshToken: "body-supplied" }],
  ])("returns 204 with no body and issues nothing when %s", async (_, payload) => {
    const csrf = await api.csrf();
    const res = await refresh({ cookie: csrf.cookie, token: csrf.token, payload });

    // A signed-out visit: nothing to resume, and not an error for the browser to log.
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe("");
    expect(refreshCookie(res)).toBeUndefined();
    expect(authService.refreshAccessToken).not.toHaveBeenCalled();
  });

  it("returns 401 for an invalid or expired refresh cookie", async () => {
    authService.refreshAccessToken.mockRejectedValue(
      new AuthenticationError("Invalid or expired refresh token")
    );
    const res = await refresh();
    expect(res.statusCode).toBe(401);
  });
});

// ─── Logout ───────────────────────────────────────────────────────────────────

describe("POST /api/auth/logout", () => {
  it("returns 204 with no body and clears the refresh cookie", async () => {
    const res = await postWithCsrf("/api/auth/logout", { auth: true });
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe("");
    expect(refreshCookie(res)!.value).toBe("");
  });

  it("returns 401 without auth token", async () => {
    const res = await postWithCsrf("/api/auth/logout");
    expect(res.statusCode).toBe(401);
  });
});

// ─── Change password ──────────────────────────────────────────────────────────

describe("POST /api/auth/change-password", () => {
  const change = (payload: object = passwordBody, auth = true) =>
    postWithCsrf("/api/auth/change-password", { payload, auth });

  it("returns 204, audits, and clears the refresh cookie so the session must re-auth", async () => {
    const res = await change();

    expect(res.statusCode).toBe(204);
    expect(authService.changePassword).toHaveBeenCalledWith(
      "user-1",
      "old-password-1",
      "brand-new-password-1"
    );
    expect(audit.auditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user-1", action: "CHANGE_PASSWORD", resource: "user" })
    );
    expect(refreshCookie(res)!.value).toBe("");
  });

  it("returns 401 without an auth token", async () => {
    const res = await change(passwordBody, false);
    expect(res.statusCode).toBe(401);
    expect(authService.changePassword).not.toHaveBeenCalled();
  });

  it("returns 400 when the new password is too short", async () => {
    const res = await change({ ...passwordBody, newPassword: "short" });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 401 when the current password is wrong", async () => {
    authService.changePassword.mockRejectedValue(
      new AuthenticationError("Current password is incorrect")
    );
    const res = await change({ ...passwordBody, currentPassword: "wrong-password" });
    expect(res.statusCode).toBe(401);
  });
});

// ─── Forgot / reset password ──────────────────────────────────────────────────

describe("POST /api/auth/forgot-password", () => {
  const forgot = (email: string) =>
    postWithCsrf("/api/auth/forgot-password", { payload: { email } });
  const tokenFor = { token: "signed-token", email: "user@test.com", userId: "user-1" };

  it("returns a generic 204 when the account exists and sends an email", async () => {
    authService.createPasswordResetToken.mockResolvedValue(tokenFor);
    const res = await forgot("user@test.com");
    expect(res.statusCode).toBe(204);
    expect(mailer.sendPasswordResetEmail).toHaveBeenCalledWith(
      "user@test.com",
      "signed-token",
      expect.anything()
    );
  });

  it("returns the SAME generic 204 when the account does not exist (no enumeration)", async () => {
    const existsRes = await forgot("user@test.com");
    const missingRes = await forgot("nobody@test.com");

    expect(existsRes.statusCode).toBe(204);
    expect(missingRes.statusCode).toBe(204);
    // Identical body — response must not reveal which emails have accounts.
    expect(missingRes.body).toBe(existsRes.body);
    expect(mailer.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it("audits the request either way, without storing the entered email", async () => {
    authService.createPasswordResetToken.mockResolvedValueOnce(tokenFor);
    await forgot("User@Test.com");
    await forgot("nobody@test.com");

    const [matched, unmatched] = auditCalls("PASSWORD_RESET_REQUEST");
    expect(auditCalls("PASSWORD_RESET_REQUEST")).toHaveLength(2);
    expect(matched.userId).toBe("user-1");
    expect(unmatched.userId).toBeUndefined();
    for (const entry of [matched, unmatched]) {
      expect(entry.metadata).toBeUndefined();
      expect(JSON.stringify(entry).toLowerCase()).not.toContain("@test.com");
    }
  });

  it.each([
    ["does not wait for the email to send", () => new Promise<void>(() => {})],
    ["still answers when the email send fails", () => Promise.reject(new Error("smtp down"))],
  ])("returns the generic 204 and %s", async (_, sendImpl) => {
    authService.createPasswordResetToken.mockResolvedValue(tokenFor);
    mailer.sendPasswordResetEmail.mockImplementationOnce(sendImpl);
    const res = await forgot("user@test.com");
    expect(res.statusCode).toBe(204);
  });

  it("returns 400 for a malformed email", async () => {
    const res = await forgot("not-an-email");
    expect(res.statusCode).toBe(400);
    expect(authService.createPasswordResetToken).not.toHaveBeenCalled();
  });
});

describe("POST /api/auth/reset-password", () => {
  const reset = (token: string, newPassword = "brand-new-password-1") =>
    postWithCsrf("/api/auth/reset-password", { payload: { token, newPassword } });

  it("returns 204 and audits PASSWORD_RESET for the resolved user", async () => {
    const res = await reset("valid-token");
    expect(res.statusCode).toBe(204);
    expect(authService.resetPassword).toHaveBeenCalledWith("valid-token", "brand-new-password-1");
    expect(audit.auditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user-1", action: "PASSWORD_RESET", resource: "user" })
    );
  });

  it("returns 400 for an invalid/expired token", async () => {
    authService.resetPassword.mockRejectedValue(
      new ValidationError("This reset link is invalid or has expired")
    );
    const res = await reset("bad-token");
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 400 when the new password is too short", async () => {
    const res = await reset("valid-token", "short");
    expect(res.statusCode).toBe(400);
  });
});

describe("user-scoped auth routes work without an active household", () => {
  beforeEach(() => {
    authMiddleware.mockImplementation(async () => {
      throw new AuthenticationError("No active household");
    });
  });

  it("POST /logout", async () => {
    const res = await postWithCsrf("/api/auth/logout", { auth: true });
    expect(res.statusCode).toBe(204);
    expect(authService.revokeAllUserTokens).toHaveBeenCalledWith("user-1");
  });

  it("POST /change-password", async () => {
    const res = await postWithCsrf("/api/auth/change-password", {
      auth: true,
      payload: { currentPassword: "old-password-123", newPassword: "new-password-1234" },
    });
    expect(res.statusCode).toBe(204);
  });
});
