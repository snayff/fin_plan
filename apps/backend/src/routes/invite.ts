import type { FastifyInstance, RouteShorthandOptions, onRequestHookHandler } from "fastify";
import { householdService } from "../services/household.service";
import { inviteFlowService } from "../services/invite-flow.service";
import { userOnlyAuth } from "../middleware/auth.middleware";
import { actorIdentity } from "../lib/actor-ctx.js";
import { defineRoute } from "../lib/define-route.js";
import { replyWithSession } from "../lib/session-reply.js";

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

  // Validate an invite token — returns household name and the masked invited
  // email. No auth required (the invite landing page shows it before sign-up).
  defineRoute(fastify, "GET /api/auth/invite/:token", {}, async ({ params }) =>
    inviteFlowService.describeInvite(params.token)
  );

  // New user accepts invite — creates account and joins household.
  // No auth required. The session is issued by authService.issueSession, the
  // same path as login/register, and is remembered (persistent cookie).
  defineRoute(
    fastify,
    "POST /api/auth/invite/:token/accept",
    acceptOpts,
    async ({ req, reply, params, body }) => {
      const session = await inviteFlowService.acceptInvite(params.token, body, {
        ipAddress: req.ip,
        userAgent: req.headers["user-agent"],
      });
      return replyWithSession(reply, session, { rememberMe: true, statusCode: 201 });
    }
  );

  // Existing logged-in user joins household via invite. User-scoped auth: the
  // user may have no active household yet (e.g. just registered).
  defineRoute(
    fastify,
    "POST /api/auth/invite/:token/join",
    { preHandler: [userOnlyAuth] },
    async ({ req, params }) =>
      householdService.joinViaInvite(params.token, req.user!.userId, actorIdentity(req))
  );
}
