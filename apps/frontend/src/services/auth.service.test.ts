import { describe, it, expect, beforeEach } from "bun:test";
import { server } from "../test/msw/server";
import { mockError, mockRoute } from "../test/msw/contract";
import { setAuthenticated } from "../test/helpers/auth";
import { authSessionFixture, userFixture as mockUser } from "../test/msw/fixtures";
import { authService, NO_SESSION } from "./auth.service";

// Ensures authStore.user is non-null so handleTokenRefresh takes the
// updateAccessToken path rather than the cold-start getCurrentUser path,
// which would deadlock when /api/auth/me is overridden to return 401.
beforeEach(() => setAuthenticated());

// ─── login ────────────────────────────────────────────────────────────────────

describe("authService.login", () => {
  it("returns the user and access token on valid credentials", async () => {
    server.use(mockRoute("POST /api/auth/login", authSessionFixture));
    const result = await authService.login({ email: "test@example.com", password: "password" });
    expect(result.user.id).toBe(mockUser.id);
    expect(result.user.email).toBe(mockUser.email);
    expect(result.accessToken).toBe("test-token");
  });

  it("throws on 401 response from server", async () => {
    server.use(
      mockError("POST /api/auth/login", 401, "Invalid credentials", "INVALID_CREDENTIALS")
    );
    await expect(
      authService.login({ email: "wrong@example.com", password: "bad" })
    ).rejects.toMatchObject({ statusCode: 401 });
  });
});

// ─── register ─────────────────────────────────────────────────────────────────

describe("authService.register", () => {
  it("returns the user and access token on successful registration", async () => {
    server.use(mockRoute("POST /api/auth/register", authSessionFixture, { status: 201 }));
    const result = await authService.register({
      email: "new@example.com",
      password: "password",
      name: "New User",
    });
    expect(result.user.id).toBe(mockUser.id);
    expect(result.accessToken).toBe("test-token");
  });

  it("surfaces the backend's generic registration failure", async () => {
    server.use(
      mockError("POST /api/auth/register", 400, "Registration failed", "VALIDATION_ERROR")
    );
    await expect(
      authService.register({ email: "existing@example.com", password: "password", name: "User" })
    ).rejects.toMatchObject({ statusCode: 400, message: "Registration failed" });
  });
});

// ─── logout ───────────────────────────────────────────────────────────────────

describe("authService.logout", () => {
  it("resolves on 204", async () => {
    // The default handler answers 204, as the route does.
    const result = await authService.logout("mock-access-token");
    expect(result).toBeUndefined();
  });

  it("throws on 500 server error", async () => {
    server.use(mockError("POST /api/auth/logout", 500, "Server error", "INTERNAL_ERROR"));
    await expect(authService.logout("mock-access-token")).rejects.toMatchObject({
      statusCode: 500,
    });
  });
});

// ─── getCurrentUser ───────────────────────────────────────────────────────────

describe("authService.getCurrentUser", () => {
  it("returns the current user when authenticated", async () => {
    const result = await authService.getCurrentUser("mock-access-token");
    expect(result.id).toBe(mockUser.id);
    expect(result.email).toBe(mockUser.email);
  });

  it("throws on 401 when token is invalid", async () => {
    server.use(mockError("GET /api/auth/me", 401, "Invalid token", "AUTHENTICATION_ERROR"));
    await expect(authService.getCurrentUser("mock-access-token")).rejects.toMatchObject({
      statusCode: 401,
    });
  });
});

// ─── updateProfile ────────────────────────────────────────────────────────────

describe("authService.updateProfile", () => {
  it("sends the change and returns the updated user", async () => {
    let sent: unknown;
    server.use(
      mockRoute("PATCH /api/auth/me", async ({ request }) => {
        sent = await request.json();
        return { ...mockUser, name: "Updated Name" };
      })
    );
    const result = await authService.updateProfile("mock-access-token", { name: "Updated Name" });
    expect(sent).toEqual({ name: "Updated Name" });
    expect(result.name).toBe("Updated Name");
  });

  it("throws on 400 validation error", async () => {
    server.use(mockError("PATCH /api/auth/me", 400, "Name is required", "VALIDATION_ERROR"));
    await expect(
      authService.updateProfile("mock-access-token", { name: "" })
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

// ─── refreshToken ─────────────────────────────────────────────────────────────

describe("authService.refreshToken", () => {
  it("returns a new accessToken on success", async () => {
    const result = await authService.refreshToken();
    expect(result.accessToken).toBe("new-access-token");
  });

  it("rejects with NO_SESSION when there is no session to resume (204)", async () => {
    server.use(mockRoute("POST /api/auth/refresh", undefined));
    await expect(authService.refreshToken()).rejects.toMatchObject({ code: NO_SESSION });
  });

  it("throws on 401 when refresh token is expired", async () => {
    server.use(
      mockError("POST /api/auth/refresh", 401, "Refresh token expired", "AUTHENTICATION_ERROR")
    );
    await expect(authService.refreshToken()).rejects.toMatchObject({ statusCode: 401 });
  });
});

// ─── changePassword ───────────────────────────────────────────────────────────

describe("authService.changePassword", () => {
  it("resolves on 204", async () => {
    server.use(mockRoute("POST /api/auth/change-password", undefined));
    await expect(
      authService.changePassword("mock-access-token", {
        currentPassword: "old-password-1",
        newPassword: "brand-new-password-1",
      })
    ).resolves.toBeUndefined();
  });

  it("throws on 401 when the current password is wrong", async () => {
    server.use(
      mockError(
        "POST /api/auth/change-password",
        401,
        "Current password is incorrect",
        "AUTH_ERROR"
      )
    );
    await expect(
      authService.changePassword("mock-access-token", {
        currentPassword: "wrong",
        newPassword: "brand-new-password-1",
      })
    ).rejects.toMatchObject({ statusCode: 401 });
  });
});

// ─── forgotPassword ───────────────────────────────────────────────────────────

describe("authService.forgotPassword", () => {
  it("resolves on 204", async () => {
    server.use(mockRoute("POST /api/auth/forgot-password", undefined));
    await expect(authService.forgotPassword("user@example.com")).resolves.toBeUndefined();
  });

  it("throws on 400 for a malformed email", async () => {
    server.use(
      mockError("POST /api/auth/forgot-password", 400, "Invalid email", "VALIDATION_ERROR")
    );
    await expect(authService.forgotPassword("nope")).rejects.toMatchObject({ statusCode: 400 });
  });
});

// ─── resetPassword ────────────────────────────────────────────────────────────

describe("authService.resetPassword", () => {
  it("resolves on 204", async () => {
    server.use(mockRoute("POST /api/auth/reset-password", undefined));
    await expect(
      authService.resetPassword({ token: "valid-token", newPassword: "brand-new-password-1" })
    ).resolves.toBeUndefined();
  });

  it("throws on 400 for an invalid or expired token", async () => {
    server.use(
      mockError(
        "POST /api/auth/reset-password",
        400,
        "This reset link is invalid or has expired",
        "VALIDATION_ERROR"
      )
    );
    await expect(
      authService.resetPassword({ token: "bad", newPassword: "brand-new-password-1" })
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
