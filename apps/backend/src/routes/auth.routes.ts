import type {
  FastifyInstance,
  FastifyRequest,
  RouteShorthandOptions,
  onRequestHookHandler,
} from "fastify";
import { authService } from "../services/auth.service";
import { authFlowService } from "../services/auth-flow.service";
import { auditEvent } from "../services/audit.service";
import { userOnlyAuth } from "../middleware/auth.middleware";
import { setRefreshTokenCookie, clearRefreshTokenCookie } from "../lib/refresh-cookie";
import { replyWithSession } from "../lib/session-reply";
import { NotFoundError } from "../utils/errors";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
} from "@finplan/shared";

function requestContext(request: FastifyRequest) {
  return { ipAddress: request.ip, userAgent: request.headers["user-agent"] };
}

/** The bearer token of the current request, if any. */
function bearerToken(request: FastifyRequest): string | undefined {
  const authHeader = request.headers.authorization;
  return authHeader?.split(" ")[1] || undefined;
}

/*
 * Routes here parse input, call authFlowService (which does the work and
 * writes the audit events) and shape the reply, including the refresh cookie.
 * The three /sessions routes are due for removal and are left as they are.
 */
export async function authRoutes(fastify: FastifyInstance) {
  // CSRF protection for state-changing endpoints.
  // Tokens are issued by GET /csrf-token and sent back in the X-CSRF-Token
  // header (the frontend ApiClient does this automatically for every POST).
  //
  // fastify.csrfProtection returns the (thenable) reply object when it
  // rejects a request, which makes the hook runner resume the lifecycle
  // after the 403 has already been sent. Wrapping it discards the return
  // value so a rejected request stops here.
  const csrfProtection: onRequestHookHandler = (request, reply, done) => {
    fastify.csrfProtection(request, reply, done);
  };

  // Rate limit configurations for auth endpoints. login/register also require
  // a CSRF token (SEC-5) — the frontend already sends one on every POST, so
  // this closes the gap where they were the only unprotected state-changers.
  const loginOpts: RouteShorthandOptions = {
    onRequest: csrfProtection,
    config: {
      rateLimit: {
        max: 5,
        timeWindow: "15 minutes",
      },
    },
  };

  const registerOpts: RouteShorthandOptions = {
    onRequest: csrfProtection,
    config: {
      rateLimit: {
        max: 10,
        timeWindow: "1 hour",
      },
    },
  };

  const refreshOpts: RouteShorthandOptions = {
    onRequest: csrfProtection,
    config: {
      rateLimit: {
        max: 10,
        timeWindow: "15 minutes",
      },
    },
  };

  // Rate limits for the password change/forgot/reset flows (SEC-2). Forgot is
  // tightly capped to blunt enumeration/spam; reset a little higher for retries.
  const forgotPasswordOpts: RouteShorthandOptions = {
    onRequest: csrfProtection,
    config: {
      rateLimit: {
        max: 5,
        timeWindow: "1 hour",
      },
    },
  };

  const resetPasswordOpts: RouteShorthandOptions = {
    onRequest: csrfProtection,
    config: {
      rateLimit: {
        max: 10,
        timeWindow: "1 hour",
      },
    },
  };

  /**
   * POST /api/auth/register
   * Register a new user
   * Rate limit: 10 attempts per hour per IP
   */
  fastify.post("/register", registerOpts, async (request, reply) => {
    const body = registerSchema.parse(request.body);
    const session = await authFlowService.register(body, requestContext(request));
    return replyWithSession(reply, session, { rememberMe: false, statusCode: 201 });
  });

  /**
   * POST /api/auth/login
   * Login user
   * Rate limit: 5 attempts per 15 minutes per IP
   */
  fastify.post("/login", loginOpts, async (request, reply) => {
    const body = loginSchema.parse(request.body);
    const session = await authFlowService.login(body, requestContext(request));
    return replyWithSession(reply, session, { rememberMe: body.rememberMe, statusCode: 200 });
  });

  /**
   * GET /api/auth/me
   * Get current user (protected route).
   *
   * Uses userOnlyAuth (not authMiddleware) because a freshly-registered user has
   * no household yet — they sit on /welcome to create one. The frontend's session
   * restore calls /me on every hard navigation/reload and routes on the returned
   * `activeHouseholdId` (null → /welcome). Requiring an active household here would
   * 401 those users and break session restore.
   */
  fastify.get("/me", { preHandler: userOnlyAuth }, async (request, reply) => {
    return reply.send(await authFlowService.getCurrentUser(request.user!.userId));
  });

  /**
   * PATCH /api/auth/me
   * Update current user profile (name). User-scoped — no active household required
   * (see GET /me rationale above).
   */
  fastify.patch("/me", { preHandler: userOnlyAuth }, async (request, reply) => {
    const { name } = updateProfileSchema.parse(request.body);
    const user = await authFlowService.updateProfile(
      request.user!.userId,
      name,
      requestContext(request)
    );
    return reply.send(user);
  });

  /**
   * POST /api/auth/refresh
   * Refresh access token using refresh token
   * Rate limit: 10 attempts per 15 minutes per IP
   * The refresh token is read from the httpOnly cookie only — it is never
   * accepted from the request body.
   *
   * With no refresh cookie there is no session to resume: answer 204 with no
   * body (nothing is issued). Every signed-out page load makes this call, so
   * it is an expected outcome, not an error for the browser to log.
   */
  fastify.post("/refresh", refreshOpts, async (request, reply) => {
    const refreshToken = request.cookies.refreshToken;
    if (!refreshToken) {
      return reply.status(204).send();
    }

    const result = await authFlowService.refresh(refreshToken, requestContext(request));

    // Always set the rotated refresh token as a new cookie; the body carries
    // the access token and the user, so a cold start needs no GET /me.
    const maxAgeSeconds = Math.max(1, Math.floor((result.expiresAt.getTime() - Date.now()) / 1000));
    setRefreshTokenCookie(reply, result.refreshToken, {
      rememberMe: result.rememberMe,
      maxAgeSeconds,
    });
    return reply.send({ accessToken: result.accessToken, user: result.user });
  });

  /**
   * GET /api/auth/csrf-token
   * Get CSRF token for state-changing requests
   */
  fastify.get("/csrf-token", async (_request, reply) => {
    const token = await reply.generateCsrf();
    return reply.send({ csrfToken: token });
  });

  /**
   * POST /api/auth/logout
   * Logout user: revokes the access token and every refresh token, clears the
   * refresh cookie. Requires a CSRF token in addition to the access token.
   */
  fastify.post(
    "/logout",
    { onRequest: csrfProtection, preHandler: userOnlyAuth },
    async (request, reply) => {
      await authFlowService.logout(
        request.user!.userId,
        bearerToken(request),
        requestContext(request)
      );
      clearRefreshTokenCookie(reply);
      return reply.status(204).send();
    }
  );

  /**
   * POST /api/auth/change-password
   * Change the password for an authenticated user (SEC-2).
   * Verifies the current password, sets the new one, and revokes all sessions
   * (including the current one) so every device must re-authenticate. Requires
   * a CSRF token in addition to the access token.
   */
  fastify.post(
    "/change-password",
    { onRequest: csrfProtection, preHandler: userOnlyAuth },
    async (request, reply) => {
      const body = changePasswordSchema.parse(request.body);
      await authFlowService.changePassword(
        request.user!.userId,
        body,
        bearerToken(request),
        requestContext(request)
      );
      // The acting session ends too: clear its refresh cookie.
      clearRefreshTokenCookie(reply);
      return reply.status(204).send();
    }
  );

  /**
   * POST /api/auth/forgot-password
   * Request a password-reset email (SEC-2). Always returns the same 204,
   * whether or not the account exists — no enumeration. When the account
   * exists, a single-use, 1-hour reset token is emailed.
   */
  fastify.post("/forgot-password", forgotPasswordOpts, async (request, reply) => {
    const { email } = forgotPasswordSchema.parse(request.body);
    await authFlowService.forgotPassword(email, requestContext(request), request.log);
    return reply.status(204).send();
  });

  /**
   * POST /api/auth/reset-password
   * Complete a password reset using a token from the reset email (SEC-2).
   * Validates the single-use token, sets the new password, and revokes all
   * sessions. Errors are generic and never reveal token/account state.
   */
  fastify.post("/reset-password", resetPasswordOpts, async (request, reply) => {
    const body = resetPasswordSchema.parse(request.body);
    await authFlowService.resetPassword(body, requestContext(request));
    return reply.status(204).send();
  });

  /**
   * GET /api/auth/sessions
   * List active sessions for the current user
   */
  fastify.get("/sessions", { preHandler: userOnlyAuth }, async (request, reply) => {
    const userId = request.user!.userId;
    const sessions = await authService.getUserSessions(userId);
    return reply.send({ sessions });
  });

  /**
   * DELETE /api/auth/sessions/:familyId
   * Revoke a specific session
   */
  fastify.delete("/sessions/:familyId", { preHandler: userOnlyAuth }, async (request, reply) => {
    const userId = request.user!.userId;
    const { familyId } = request.params as { familyId: string };

    const revoked = await authService.revokeSession(familyId, userId);
    if (!revoked) {
      throw new NotFoundError("Session not found");
    }

    await auditEvent({
      userId,
      action: "SESSION_REVOKED",
      resource: "session",
      resourceId: familyId,
      ...requestContext(request),
    });

    return reply.send({ message: "Session revoked" });
  });

  /**
   * DELETE /api/auth/sessions
   * Revoke all sessions (logout everywhere)
   */
  fastify.delete("/sessions", { preHandler: userOnlyAuth }, async (request, reply) => {
    const userId = request.user!.userId;

    await authService.revokeAllUserTokens(userId);

    await auditEvent({
      userId,
      action: "ALL_SESSIONS_REVOKED",
      resource: "session",
      ...requestContext(request),
    });

    clearRefreshTokenCookie(reply);
    return reply.send({ message: "All sessions revoked" });
  });
}
