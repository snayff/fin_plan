import { describe, it, expect, mock, beforeEach } from "bun:test";
import { Prisma } from "@prisma/client";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";
import { buildUser } from "../test/fixtures";

// Mock modules BEFORE imports
mock.module("../config/database", () => ({ prisma: prismaMock }));

const hashPassword = mock(async (_p: string) => "$2b$12$newHash");
const verifyPassword = mock(async (_p: string, _h: string) => true);
mock.module("../utils/password", () => ({
  hashPassword,
  verifyPassword,
  TIMING_EQUALIZATION_HASH: "$2b$12$timingHash",
}));

const verifyRefreshToken = mock((_t: string): { userId: string } => ({ userId: "user-1" }));
mock.module("../utils/jwt", () => ({
  generateAccessToken: () => "mock-access-token",
  generateRefreshToken: () => "mock-refresh-token",
  hashToken: () => "mock-refresh-token-hash",
  generateTokenFamily: () => "mock-family-id",
  verifyRefreshToken,
}));

const generatePasswordResetToken = mock((_id: string, _h: string) => "signed-reset-token");
const verifyPasswordResetToken = mock((_t: string, _h: string): { userId: string } | null => ({
  userId: "user-1",
}));
const peekPasswordResetTokenUserId = mock((_t: string): string | null => "user-1");
mock.module("../utils/password-reset-token", () => ({
  generatePasswordResetToken,
  verifyPasswordResetToken,
  peekPasswordResetTokenUserId,
  PASSWORD_RESET_TOKEN_TTL_MS: 3_600_000,
}));

import { authService } from "./auth.service";
import { AuthenticationError, ValidationError } from "../utils/errors";

const DAY = 24 * 60 * 60 * 1000;
const FAMILY_REVOKE = { where: { familyId: "mock-family-id" }, data: { isRevoked: true } };
const REVOKE_ALL = { where: { userId: "user-1", isRevoked: false }, data: { isRevoked: true } };

beforeEach(() => {
  resetPrismaMocks();
  for (const m of [
    hashPassword,
    verifyPassword,
    verifyRefreshToken,
    generatePasswordResetToken,
    verifyPasswordResetToken,
    peekPasswordResetTokenUserId,
  ]) {
    m.mockClear();
  }
  hashPassword.mockResolvedValue("$2b$12$newHash");
  verifyPassword.mockResolvedValue(true);
  verifyRefreshToken.mockImplementation(() => ({ userId: "user-1" }));
  verifyPasswordResetToken.mockReturnValue({ userId: "user-1" });
  peekPasswordResetTokenUserId.mockReturnValue("user-1");
  prismaMock.refreshToken.create.mockResolvedValue({ id: "rt-1" });
  prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.user.update.mockResolvedValue(buildUser({ id: "user-1" }));
});

describe("authService.register", () => {
  const input = { email: "TEST@EXAMPLE.COM", password: "validpassword1", name: "Test User" };

  it("creates a lowercased user with hashed password and defaults, and issues a session", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.user.create.mockResolvedValue(buildUser());

    const result = await authService.register(input);

    expect(hashPassword).toHaveBeenCalledWith("validpassword1");
    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { email: "test@example.com" },
    });
    expect(prismaMock.user.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: "test@example.com",
        passwordHash: "$2b$12$newHash",
        preferences: expect.objectContaining({ currency: "GBP", theme: "dark" }),
      }),
    });
    expect(prismaMock.refreshToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        rememberMe: false,
        expiresAt: expect.any(Date),
        sessionExpiresAt: expect.any(Date),
      }),
    });
    expect(result.accessToken).toBe("mock-access-token");
    expect(result.refreshToken).toBe("mock-refresh-token");
    expect(result.user).not.toHaveProperty("passwordHash");
  });

  it("fails a duplicate email with the generic 400 error, after hashing so both cost the same", async () => {
    prismaMock.user.findUnique.mockResolvedValue(buildUser());
    await expect(authService.register(input)).rejects.toMatchObject({
      name: "ValidationError",
      statusCode: 400,
      message: "Registration failed",
    });
    expect(hashPassword).toHaveBeenCalledTimes(1);
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });
});

describe("authService.login", () => {
  it("issues a session recording rememberMe and request metadata, without secrets", async () => {
    prismaMock.user.findUnique.mockResolvedValue(buildUser({ passwordHash: "$2b$12$stored" }));

    const result = await authService.login({
      email: "Test@Test.com",
      password: "validpassword1",
      rememberMe: true,
      ipAddress: "10.0.0.1",
      userAgent: "agent",
    });

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({ where: { email: "test@test.com" } });
    expect(verifyPassword).toHaveBeenCalledWith("validpassword1", "$2b$12$stored");
    expect(prismaMock.refreshToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        rememberMe: true,
        ipAddress: "10.0.0.1",
        userAgent: "agent",
        expiresAt: expect.any(Date),
        sessionExpiresAt: expect.any(Date),
      }),
    });
    expect(result.accessToken).toBe("mock-access-token");
    expect(result.refreshToken).toBe("mock-refresh-token");
    expect(result.user).not.toHaveProperty("passwordHash");
  });

  it("rejects an unknown email after an equivalent-cost hash comparison", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    await expect(
      authService.login({ email: "unknown@test.com", password: "pass123456789" })
    ).rejects.toThrow("Invalid credentials");
    expect(verifyPassword).toHaveBeenCalledWith("pass123456789", "$2b$12$timingHash");
  });

  it("rejects a wrong password", async () => {
    prismaMock.user.findUnique.mockResolvedValue(buildUser());
    verifyPassword.mockResolvedValue(false);
    await expect(
      authService.login({ email: "test@test.com", password: "wrongpassword" })
    ).rejects.toThrow("Invalid credentials");
    expect(prismaMock.refreshToken.create).not.toHaveBeenCalled();
  });
});

describe("authService user lookups and updates", () => {
  it("findUserById strips the password hash, or returns null", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(buildUser()).mockResolvedValueOnce(null);
    const found = await authService.findUserById("user-1");
    expect(found).not.toBeNull();
    expect(found).not.toHaveProperty("passwordHash");
    expect(await authService.findUserById("missing")).toBeNull();
  });

  it("findUserByEmail lowercases and returns the full record", async () => {
    const user = buildUser({ email: "person@example.com" });
    prismaMock.user.findUnique.mockResolvedValue(user);
    const result = await authService.findUserByEmail("PERSON@EXAMPLE.COM");
    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { email: "person@example.com" },
    });
    expect(result).toEqual(user as never);
  });

  it("updateUserName updates and strips the password hash", async () => {
    prismaMock.user.update.mockResolvedValue(buildUser({ name: "New Name" }));
    const result = await authService.updateUserName("user-1", "New Name");
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { name: "New Name" },
    });
    expect(result).not.toHaveProperty("passwordHash");
  });

  it.each([
    [
      "P2025 becomes NotFoundError",
      new Prisma.PrismaClientKnownRequestError("not found", { code: "P2025", clientVersion: "5" }),
      "User not found",
    ],
    ["other errors are rethrown unchanged", new Error("connection lost"), "connection lost"],
  ])("updateUserName: %s", async (_label, err, message) => {
    prismaMock.user.update.mockRejectedValue(err);
    await expect(authService.updateUserName("user-1", "x")).rejects.toThrow(message);
  });
});

describe("authService.refreshAccessToken", () => {
  function setToken(overrides: Record<string, unknown> = {}) {
    prismaMock.refreshToken.findUnique.mockResolvedValue({
      id: "rt-1",
      userId: "user-1",
      familyId: "mock-family-id",
      isRevoked: false,
      rememberMe: true,
      expiresAt: new Date(Date.now() + 60_000),
      sessionExpiresAt: new Date(Date.now() + 30 * DAY),
      ...overrides,
    });
    prismaMock.user.findUnique.mockResolvedValue(buildUser({ id: "user-1" }));
  }

  it("rotates atomically: claims the old token and stores a new one in the same family", async () => {
    setToken();

    const result = await authService.refreshAccessToken("valid-refresh-token");

    expect(result).toMatchObject({
      accessToken: "mock-access-token",
      refreshToken: "mock-refresh-token",
      rememberMe: true,
      userId: "user-1",
      user: { id: "user-1" },
    });
    expect(result.user).not.toHaveProperty("passwordHash");
    expect(prismaMock.$transaction).toHaveBeenCalled();
    // The revoke is a guarded claim on the un-revoked row, not a blind update
    expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { id: "rt-1", isRevoked: false },
      data: expect.objectContaining({ isRevoked: true }),
    });
    expect(prismaMock.refreshToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ familyId: "mock-family-id", rememberMe: true }),
    });
  });

  it("caps rotated idle expiry to the absolute session expiry", async () => {
    const sessionExpiresAt = new Date(Date.now() + 2 * DAY);
    setToken({ sessionExpiresAt });

    const result = await authService.refreshAccessToken("valid-refresh-token");

    expect(result.expiresAt.getTime()).toBeLessThanOrEqual(sessionExpiresAt.getTime());
    expect(result.sessionExpiresAt.getTime()).toBe(sessionExpiresAt.getTime());
  });

  it("revokes the whole family when the token was concurrently rotated", async () => {
    setToken();
    // First updateMany = claim attempt (loses the race), second = family revoke
    prismaMock.refreshToken.updateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 2 });

    await expect(authService.refreshAccessToken("tok")).rejects.toThrow("reuse detected");
    expect(prismaMock.refreshToken.create).not.toHaveBeenCalled();
    expect(prismaMock.refreshToken.updateMany).toHaveBeenLastCalledWith(FAMILY_REVOKE);
  });

  it("revokes the whole family when a revoked token is replayed", async () => {
    setToken({ isRevoked: true });
    await expect(authService.refreshAccessToken("tok")).rejects.toThrow("reuse detected");
    expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledWith(FAMILY_REVOKE);
  });

  it.each<[string, () => void, string]>([
    [
      "the token is not in the database",
      () => prismaMock.refreshToken.findUnique.mockResolvedValue(null),
      "Invalid refresh token",
    ],
    [
      "the token is idle-expired",
      () => setToken({ expiresAt: new Date(Date.now() - 1_000) }),
      "Refresh token expired",
    ],
    [
      "the absolute session cap is reached",
      () => setToken({ sessionExpiresAt: new Date(Date.now() - 1_000) }),
      "Session expired - please login again",
    ],
    [
      "the owning user no longer exists",
      () => {
        setToken();
        prismaMock.user.findUnique.mockResolvedValue(null);
      },
      "User not found",
    ],
    [
      "a non-auth error is thrown (wrapped generically)",
      () =>
        verifyRefreshToken.mockImplementation(() => {
          throw new Error("malformed jwt");
        }),
      "Invalid or expired refresh token",
    ],
  ])("rejects when %s", async (_label, arrange, message) => {
    arrange();
    await expect(authService.refreshAccessToken("tok")).rejects.toThrow(message);
  });

  it("requires a refresh token", async () => {
    await expect(authService.refreshAccessToken("")).rejects.toThrow("Refresh token is required");
  });
});

describe("authService session revocation helpers", () => {
  it("revokeAllUserTokens revokes every active token for the user", async () => {
    await authService.revokeAllUserTokens("user-1");
    expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledWith(REVOKE_ALL);
  });

  it("revokeTokenFamily scopes revocation to one family and user", async () => {
    await authService.revokeTokenFamily("fam-9", "user-1");
    expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { familyId: "fam-9", userId: "user-1" },
      data: { isRevoked: true },
    });
  });
});

describe("authService password changes", () => {
  const PASSWORD_UPDATE = { where: { id: "user-1" }, data: { passwordHash: "$2b$12$newHash" } };

  it("changePassword verifies the current password, sets the new hash and revokes all sessions", async () => {
    prismaMock.user.findUnique.mockResolvedValue(
      buildUser({ id: "user-1", passwordHash: "$2b$12$oldHash" })
    );

    await authService.changePassword("user-1", "current-pass", "brand-new-password");

    expect(verifyPassword).toHaveBeenCalledWith("current-pass", "$2b$12$oldHash");
    expect(hashPassword).toHaveBeenCalledWith("brand-new-password");
    expect(prismaMock.user.update).toHaveBeenCalledWith(PASSWORD_UPDATE);
    expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledWith(REVOKE_ALL);
  });

  it.each<[string, () => void]>([
    ["the user does not exist", () => prismaMock.user.findUnique.mockResolvedValue(null)],
    [
      "the current password is wrong",
      () => {
        prismaMock.user.findUnique.mockResolvedValue(buildUser({ id: "user-1" }));
        verifyPassword.mockResolvedValue(false);
      },
    ],
  ])("changePassword throws AuthenticationError when %s", async (_label, arrange) => {
    arrange();
    await expect(
      authService.changePassword("user-1", "pass", "brand-new-password")
    ).rejects.toBeInstanceOf(AuthenticationError);
    expect(hashPassword).not.toHaveBeenCalled();
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("createPasswordResetToken returns a token bound to the user's hash, or null (no enumeration)", async () => {
    prismaMock.user.findUnique
      .mockResolvedValueOnce(
        buildUser({ id: "user-1", email: "user@test.com", passwordHash: "$2b$12$h" })
      )
      .mockResolvedValueOnce(null);

    expect(await authService.createPasswordResetToken("USER@test.com")).toEqual({
      token: "signed-reset-token",
      email: "user@test.com",
      userId: "user-1",
    });
    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({ where: { email: "user@test.com" } });
    expect(generatePasswordResetToken).toHaveBeenCalledWith("user-1", "$2b$12$h");

    expect(await authService.createPasswordResetToken("nobody@test.com")).toBeNull();
    expect(generatePasswordResetToken).toHaveBeenCalledTimes(1);
  });

  it("resetPassword validates the token, sets the new password and revokes sessions", async () => {
    prismaMock.user.findUnique.mockResolvedValue(
      buildUser({ id: "user-1", passwordHash: "$2b$12$oldHash" })
    );

    expect(await authService.resetPassword("valid-token", "brand-new-password")).toBe("user-1");
    expect(verifyPasswordResetToken).toHaveBeenCalledWith("valid-token", "$2b$12$oldHash");
    expect(prismaMock.user.update).toHaveBeenCalledWith(PASSWORD_UPDATE);
    expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledWith(REVOKE_ALL);
  });

  it.each<[string, () => void]>([
    [
      "the token is structurally undecodable",
      () => peekPasswordResetTokenUserId.mockReturnValue(null),
    ],
    [
      "the token references a missing user",
      () => prismaMock.user.findUnique.mockResolvedValue(null),
    ],
    [
      "the signature check fails (expired, tampered or superseded)",
      () => {
        prismaMock.user.findUnique.mockResolvedValue(buildUser({ id: "user-1" }));
        verifyPasswordResetToken.mockReturnValue(null);
      },
    ],
  ])("resetPassword throws ValidationError when %s", async (_label, arrange) => {
    arrange();
    await expect(authService.resetPassword("tok", "brand-new-password")).rejects.toBeInstanceOf(
      ValidationError
    );
    expect(hashPassword).not.toHaveBeenCalled();
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });
});
