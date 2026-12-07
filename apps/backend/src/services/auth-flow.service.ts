import { AuditAction } from "@finplan/shared";
import type { LoginInput, RegisterInput } from "@finplan/shared";
import { authService } from "./auth.service";
import type { AuthResponse, PublicUser } from "./auth.service";
import { auditEvent } from "./audit.service";
import { blacklistToken } from "../utils/tokenBlacklist";
import { decodeToken } from "../utils/jwt";
import { sendPasswordResetEmail } from "../utils/mailer";
import type { MailerLogger } from "../utils/mailer";
import { NotFoundError } from "../utils/errors";

/**
 * The account and session flows behind the auth routes.
 *
 * Each flow does the work, writes its audit event and returns what the route
 * needs to reply. Routes only parse input, read the bearer token and cookies,
 * and set or clear the refresh cookie. User-scoped audit events have no
 * household, so they use `auditEvent` rather than `audited()`.
 */

/** Where a request came from, recorded on audit rows and sessions. */
export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

/** Blacklist an access token so it can't be reused before it expires. */
async function blacklistAccessToken(accessToken: string | undefined): Promise<void> {
  if (!accessToken) return;
  const payload = decodeToken(accessToken);
  if (payload?.jti) {
    const expiresAt = payload.exp ? new Date(payload.exp * 1000) : undefined;
    await blacklistToken(payload.jti, expiresAt);
  }
}

export const authFlowService = {
  async register(input: RegisterInput, ctx: RequestContext): Promise<AuthResponse> {
    const session = await authService.register(input);
    await auditEvent({
      userId: session.user.id,
      action: "REGISTER",
      resource: "user",
      resourceId: session.user.id,
      ...ctx,
    });
    return session;
  },

  /**
   * Sign in. A failed attempt is audited against the targeted account when the
   * email matches one (best effort), and the original error is rethrown so the
   * response stays generic. The attempted email itself is never stored.
   */
  async login(input: LoginInput, ctx: RequestContext): Promise<AuthResponse> {
    try {
      const session = await authService.login({ ...input, ...ctx });
      // If the audit write exhausts its retries it throws, returning a 500 even
      // though sign-in succeeded. Accepted: silent audit loss is worse.
      await auditEvent({
        userId: session.user.id,
        action: "LOGIN_SUCCESS",
        resource: "session",
        ...ctx,
      });
      return session;
    } catch (error) {
      let targetUserId: string | undefined;
      try {
        const targetUser = await authService.findUserByEmail(input.email);
        targetUserId = targetUser?.id;
      } catch {
        // Attribution must never block the audit write or change the response.
      }
      await auditEvent({
        ...(targetUserId ? { userId: targetUserId } : {}),
        action: "LOGIN_FAILED",
        resource: "session",
        ...ctx,
      });
      throw error;
    }
  },

  async getCurrentUser(userId: string): Promise<PublicUser> {
    const user = await authService.findUserById(userId);
    if (!user) throw new NotFoundError("User not found");
    return user;
  },

  async updateProfile(userId: string, name: string, ctx: RequestContext): Promise<PublicUser> {
    const existing = await authService.findUserById(userId);
    const user = await authService.updateUserName(userId, name);
    await auditEvent({
      userId,
      action: AuditAction.UPDATE_PROFILE,
      resource: "user",
      resourceId: userId,
      metadata: { before: { name: existing?.name ?? null }, after: { name } },
      ...ctx,
    });
    return user;
  },

  /** Rotate the refresh token and issue a new access token. */
  async refresh(refreshToken: string, ctx: RequestContext) {
    const result = await authService.refreshAccessToken(refreshToken, ctx);
    await auditEvent({
      userId: result.userId,
      action: "TOKEN_REFRESH",
      resource: "session",
      ...ctx,
    });
    return result;
  },

  /** Revoke the acting access token and every refresh token of the user. */
  async logout(userId: string, accessToken: string | undefined, ctx: RequestContext) {
    await blacklistAccessToken(accessToken);
    await authService.revokeAllUserTokens(userId);
    await auditEvent({ userId, action: "LOGOUT", resource: "session", ...ctx });
  },

  /**
   * Change the password. changePassword revokes every refresh token; the
   * acting access token is blacklisted too, so every device signs in again.
   */
  async changePassword(
    userId: string,
    input: { currentPassword: string; newPassword: string },
    accessToken: string | undefined,
    ctx: RequestContext
  ) {
    await authService.changePassword(userId, input.currentPassword, input.newPassword);
    await blacklistAccessToken(accessToken);
    await auditEvent({
      userId,
      action: "CHANGE_PASSWORD",
      resource: "user",
      resourceId: userId,
      ...ctx,
    });
  },

  /**
   * Request a password-reset email. Both outcomes do the same awaited work
   * (one lookup, one audit write), so response time does not depend on the
   * account existing. The email is sent in the background; a failure is logged.
   * The request is audited against the account when the email matches one; the
   * email that was entered is never stored.
   */
  async forgotPassword(email: string, ctx: RequestContext, log: MailerLogger) {
    const result = await authService.createPasswordResetToken(email);
    if (result) {
      void sendPasswordResetEmail(result.email, result.token, log).catch((err: unknown) => {
        log.error({ err }, "Password reset email failed");
      });
    }
    await auditEvent({
      ...(result ? { userId: result.userId } : {}),
      action: "PASSWORD_RESET_REQUEST",
      resource: "user",
      ...ctx,
    });
  },

  async resetPassword(input: { token: string; newPassword: string }, ctx: RequestContext) {
    const userId = await authService.resetPassword(input.token, input.newPassword);
    await auditEvent({
      userId,
      action: "PASSWORD_RESET",
      resource: "user",
      resourceId: userId,
      ...ctx,
    });
  },
};
