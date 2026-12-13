import type { FastifyInstance, FastifyRequest, RouteShorthandOptions } from "fastify";
import { paramsSchema, type ApiRoute } from "@finplan/shared";
import { householdService, updateMemberRole } from "../services/household.service";
import { authMiddleware, userOnlyAuth } from "../middleware/auth.middleware";
import { memberService } from "../services/member.service.js";
import { actorCtx, actorCtxFor, actorIdentity } from "../lib/actor-ctx.js";
import { defineRoute, type RouteInput } from "../lib/define-route.js";
import { assertActiveHousehold } from "../services/authorisation.js";
import { exportImportRoutes } from "./export-import.routes.js";

/*
 * How /households/:id routes treat the URL id — one of two rules, never a third:
 *
 *  - Active-household routes (details, delete, invite, members, invites, role,
 *    member profiles) run behind authMiddleware. The URL id must equal the
 *    caller's active household (`assertActiveHousehold`, else 404) and data is
 *    scoped by `req.householdId!`, never the URL.
 *  - Target routes (switch, rename, leave) name a household the caller acts
 *    on, active or not. They run behind userOnlyAuth, the service checks the
 *    caller's membership of that household (`requireMembership`, 404 for both
 *    "not found" and "not a member"), and audit rows land in that household.
 */

export async function householdRoutes(fastify: FastifyInstance) {
  // Co-locate the export/import household routes here so the entire household
  // URL-space is defined in one module. Sub-registered without a prefix, so the
  // emitted paths (/api/households/export, /import, …) are unchanged.
  await fastify.register(exportImportRoutes);

  const user = { preHandler: [userOnlyAuth] };

  /**
   * An active-household route. The URL params are validated (400) and the
   * household checked (404) in a preHandler, before the handler parses the
   * body: a caller cannot tell whether a foreign household exists from a
   * validation-error differential.
   */
  function activeRoute<K extends ApiRoute>(
    key: K,
    handler: (input: RouteInput<K>) => Promise<unknown>,
    opts: RouteShorthandOptions = {}
  ) {
    const schema = paramsSchema(key)!;
    const assertUrlHousehold = async (req: FastifyRequest) => {
      const params = schema.parse(req.params) as { id: string; householdId?: string };
      assertActiveHousehold(params.householdId ?? params.id, req.householdId);
    };
    defineRoute(
      fastify,
      key,
      { ...opts, preHandler: [authMiddleware, assertUrlHousehold] },
      handler
    );
  }

  // List all households the current user belongs to
  defineRoute(fastify, "GET /api/households", user, async ({ req }) =>
    householdService.getUserHouseholds(req.user!.userId)
  );

  // Create a new household
  defineRoute(fastify, "POST /api/households", user, async ({ req, reply, body }) => {
    const household = await householdService.createHousehold(
      req.user!.userId,
      body.name,
      actorIdentity(req)
    );
    return reply.status(201).send(household);
  });

  // Switch active household (target route). User-scoped auth, so a user whose
  // active household is gone can still switch to one they belong to.
  defineRoute(
    fastify,
    "POST /api/households/:id/switch",
    user,
    async ({ req, reply, params: { id } }) => {
      await householdService.switchHousehold(req.user!.userId, id, actorCtxFor(req, id));
      return reply.status(204).send();
    }
  );

  // Get household details (members + pending invites)
  activeRoute("GET /api/households/:id", async ({ req }) =>
    householdService.getHouseholdDetails(req.householdId!, req.user!.userId)
  );

  // Rename household (owner/admin; target route)
  defineRoute(fastify, "PATCH /api/households/:id", user, async ({ req, params: { id }, body }) =>
    householdService.renameHousehold(id, req.user!.userId, body.name, actorCtxFor(req, id))
  );

  // Delete household (owner only) — cascades all household data
  activeRoute("DELETE /api/households/:id", async ({ req, reply }) => {
    await householdService.delete(req.householdId!, actorCtx(req));
    return reply.status(204).send();
  });

  // Invite a member (owner only) — rate limited: 5 invites per hour per household
  activeRoute(
    "POST /api/households/:id/invite",
    async ({ req, reply, body }) => {
      const { token, email: invitedEmail } = await householdService.inviteMember(
        req.householdId!,
        req.user!.userId,
        body.email,
        body.name,
        body.role,
        actorCtx(req)
      );
      return reply.status(201).send({ token, invitedEmail });
    },
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "1 hour",
          keyGenerator: (req) => {
            const { id } = req.params as { id: string };
            return `invite_${id}`;
          },
        },
      },
    }
  );

  // Remove a member (owner only)
  activeRoute("DELETE /api/households/:id/members/:memberId", async ({ req, reply, params }) => {
    await householdService.removeMember(
      req.householdId!,
      req.user!.userId,
      params.memberId,
      actorCtx(req)
    );
    return reply.status(204).send();
  });

  // Cancel a pending invite (owner only)
  activeRoute("DELETE /api/households/:id/invites/:inviteId", async ({ req, reply, params }) => {
    await householdService.cancelInvite(
      req.householdId!,
      req.user!.userId,
      params.inviteId,
      actorCtx(req)
    );
    return reply.status(204).send();
  });

  // Leave household (self-removal; target route)
  defineRoute(
    fastify,
    "DELETE /api/households/:id/leave",
    user,
    async ({ req, reply, params: { id } }) => {
      await householdService.leaveHousehold(id, req.user!.userId, actorCtxFor(req, id));
      return reply.status(204).send();
    }
  );

  // Update a member's role (owner/admin only). Active-household route: the role
  // attached by the auth middleware is the caller's role in this household only
  // because the ids match.
  activeRoute(
    "PATCH /api/households/:householdId/members/:userId/role",
    async ({ req, params, body }) =>
      updateMemberRole(
        {
          householdId: req.householdId!,
          callerRole: req.user!.role,
          targetUserId: params.userId,
          newRole: body.role,
        },
        actorCtx(req)
      )
  );

  // List member profiles for a household
  activeRoute("GET /api/households/:id/member-profiles", async ({ req }) =>
    memberService.listMembers(req.householdId!)
  );

  // Create a new member profile (owner only)
  activeRoute("POST /api/households/:id/member-profiles", async ({ req, reply, body }) => {
    const member = await memberService.createMember(
      req.householdId!,
      req.user!.userId,
      body,
      actorCtx(req)
    );
    return reply.status(201).send(member);
  });

  // Update a member profile (owner only)
  activeRoute(
    "PATCH /api/households/:id/member-profiles/:memberId",
    async ({ req, params, body }) =>
      memberService.updateMember(
        req.householdId!,
        req.user!.userId,
        params.memberId,
        body,
        actorCtx(req)
      )
  );

  // Delete a member profile (owner only, with optional reassignment)
  activeRoute(
    "DELETE /api/households/:id/member-profiles/:memberId",
    async ({ req, reply, params, body }) => {
      await memberService.deleteMember(
        req.householdId!,
        req.user!.userId,
        params.memberId,
        actorCtx(req),
        body?.reassignToMemberId
      );
      return reply.status(204).send();
    }
  );
}
