import type { FastifyInstance, RouteShorthandOptions, onRequestHookHandler } from "fastify";
import { z } from "zod";
import { householdService } from "../services/household.service";
import { auditEvent } from "../services/audit.service";
import { userOnlyAuth } from "../middleware/auth.middleware";
import { AuditAction, acceptInviteSchema } from "@finplan/shared";
import { actorIdentity } from "../lib/actor-ctx.js";
import { replyWithSession } from "../lib/session-reply.js";

/**
 * Invite-token route param. Tokens are 32-byte hex strings (64 chars); bounding
 * the param means a malformed token yields a consistent 400 rather than an
 * unbounded string flowing into the token-hash lookup (#SEC-6).
 */
const inviteTokenParamsSchema = z.object({
  token: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9._-]+$/),
});

function maskInviteEmail(email: string): string {
  const atIndex = email.indexOf("@");
  const localPart = atIndex >= 0 ? email.slice(0, atIndex) : email;
  const domain = atIndex >= 0 ? email.slice(atIndex + 1) : "";
  const visibleLocal = localPart.slice(0, 1);
  const maskedLocal = `${visibleLocal}${"*".repeat(Math.max(2, localPart.length - 1))}`;
  return `${maskedLocal}@${domain}`;
}

export async function inviteRoutes(fastify: FastifyInstance) {
  // Accepting an invite creates an account and signs it in, so it gets the
  // same CSRF check and per-IP cap as register (see auth.routes.ts for why the
  // CSRF hook is wrapped).
  const csrfProtection: onRequestHookHandler = (request, reply, done) => {
    fastify.csrfProtection(request, reply, done);
  };
  const acceptOpts: RouteShorthandOptions = {
    onRequest: csrfProtection,
    config: { rateLimit: { max: 10, timeWindow: "1 hour" } },
  };

  // Validate an invite token — returns household name and invited email
  // No auth required (used to show invite landing page before signup)
  fastify.get("/invite/:token", async (request, reply) => {
    const { token } = inviteTokenParamsSchema.parse(request.params);
    const invite = await householdService.validateInviteToken(token);
    return reply.send({
      householdId: invite.householdId,
      householdName: invite.household.name,
      emailRequired: Boolean(invite.email),
      maskedInvitedEmail: invite.email ? maskInviteEmail(invite.email) : null,
    });
  });

  // New user accepts invite — creates account and joins household.
  // No auth required. The session is issued by authService.issueSession, the
  // same path as login/register, and is remembered (persistent cookie).
  fastify.post("/invite/:token/accept", acceptOpts, async (request, reply) => {
    const { token } = inviteTokenParamsSchema.parse(request.params);
    const body = acceptInviteSchema.parse(request.body);
    const requestCtx = { ipAddress: request.ip, userAgent: request.headers["user-agent"] };
    const result = await householdService.acceptInvite(token, body, requestCtx);

    await auditEvent({
      userId: result.user.id,
      action: AuditAction.REGISTER,
      resource: "user",
      resourceId: result.user.id,
      metadata: { via: "invite" },
      ...requestCtx,
    });

    return replyWithSession(reply, result, { rememberMe: true, statusCode: 201 });
  });

  // Existing logged-in user joins household via invite. User-scoped auth: the
  // user may have no active household yet (e.g. just registered).
  fastify.post("/invite/:token/join", { preHandler: [userOnlyAuth] }, async (request, reply) => {
    const { token } = inviteTokenParamsSchema.parse(request.params);
    const userId = request.user!.userId;
    const household = await householdService.joinViaInvite(token, userId, actorIdentity(request));
    return reply.send({ household });
  });
}
