import { FastifyInstance } from "fastify";
import { z } from "zod";
import { householdService, updateMemberRole } from "../services/household.service";
import { authMiddleware, userOnlyAuth } from "../middleware/auth.middleware";
import { prisma } from "../config/database.js";
import { memberService } from "../services/member.service.js";
import {
  createHouseholdSchema,
  createHouseholdInviteSchema,
  renameHouseholdSchema,
  updateMemberRoleSchema,
  createMemberSchema,
  updateMemberSchema,
  deleteMemberSchema,
  idParamSchema,
  idSchema,
} from "@finplan/shared";

// Route-param schemas — malformed ids surface as a consistent 400 via the shared
// error handler instead of an untyped `request.params as { … }` cast reaching the
// service/Prisma layer (#SEC-6).
const memberParamsSchema = z.object({ id: idSchema, memberId: idSchema });
const inviteParamsSchema = z.object({ id: idSchema, inviteId: idSchema });
const memberRoleParamsSchema = z.object({ householdId: idSchema, userId: idSchema });
import { actorCtx, actorCtxFor, actorIdentity } from "../lib/actor-ctx.js";
import { assertActiveHousehold } from "../services/authorisation.js";
import { exportImportRoutes } from "./export-import.routes.js";

/*
 * How /households/:id routes treat the URL id — one of two rules, never a third:
 *
 *  - Active-household routes (details, delete, invite, members, invites, role,
 *    member profiles) run behind authMiddleware. The URL id must equal the
 *    caller's active household (`assertActiveHousehold`, else 404) and data is
 *    scoped by `request.householdId!`, never the URL.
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

  // List all households the current user belongs to
  fastify.get("/households", { preHandler: [userOnlyAuth] }, async (request, reply) => {
    const userId = request.user!.userId;
    const memberships = await householdService.getUserHouseholds(userId);
    return reply.send({ households: memberships });
  });

  // Create a new household
  fastify.post("/households", { preHandler: [userOnlyAuth] }, async (request, reply) => {
    const userId = request.user!.userId;
    const { name } = createHouseholdSchema.parse(request.body);
    const household = await householdService.createHousehold(userId, name, actorIdentity(request));
    return reply.status(201).send({ household });
  });

  // Switch active household (target route). User-scoped auth, so a user whose
  // active household is gone can still switch to one they belong to.
  fastify.post("/households/:id/switch", { preHandler: [userOnlyAuth] }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = idParamSchema.parse(request.params);
    await householdService.switchHousehold(userId, id, actorCtxFor(request, id));
    return reply.send({ success: true });
  });

  // Get household details (members + pending invites)
  fastify.get("/households/:id", { preHandler: [authMiddleware] }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = idParamSchema.parse(request.params);
    assertActiveHousehold(id, request.householdId);
    const household = await householdService.getHouseholdDetails(request.householdId, userId);
    return reply.send({ household });
  });

  // Rename household (owner/admin; target route)
  fastify.patch("/households/:id", { preHandler: [userOnlyAuth] }, async (request, reply) => {
    const userId = request.user!.userId;
    const { id } = idParamSchema.parse(request.params);
    const { name } = renameHouseholdSchema.parse(request.body);
    const household = await householdService.renameHousehold(
      id,
      userId,
      name,
      actorCtxFor(request, id)
    );
    return reply.send({ household });
  });

  // Delete household (owner only) — cascades all household data
  fastify.delete("/households/:id", { preHandler: [authMiddleware] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    assertActiveHousehold(id, request.householdId);
    await householdService.delete(request.householdId, actorCtx(request));
    return reply.status(204).send();
  });

  // Invite a member (owner only) — rate limited: 5 invites per hour per household
  fastify.post(
    "/households/:id/invite",
    {
      preHandler: [authMiddleware],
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
    },
    async (request, reply) => {
      const userId = request.user!.userId;
      const { id } = idParamSchema.parse(request.params);
      assertActiveHousehold(id, request.householdId);
      const { email, name, role } = createHouseholdInviteSchema.parse(request.body ?? {});
      const { token, email: invitedEmail } = await householdService.inviteMember(
        request.householdId,
        userId,
        email,
        name,
        role,
        actorCtx(request)
      );
      return reply.status(201).send({ token, invitedEmail });
    }
  );

  // Remove a member (owner only)
  fastify.delete(
    "/households/:id/members/:memberId",
    { preHandler: [authMiddleware] },
    async (request, reply) => {
      const userId = request.user!.userId;
      const { id, memberId } = memberParamsSchema.parse(request.params);
      assertActiveHousehold(id, request.householdId);
      await householdService.removeMember(request.householdId, userId, memberId, actorCtx(request));
      return reply.send({ success: true });
    }
  );

  // Cancel a pending invite (owner only)
  fastify.delete(
    "/households/:id/invites/:inviteId",
    { preHandler: [authMiddleware] },
    async (request, reply) => {
      const userId = request.user!.userId;
      const { id, inviteId } = inviteParamsSchema.parse(request.params);
      assertActiveHousehold(id, request.householdId);
      await householdService.cancelInvite(request.householdId, userId, inviteId, actorCtx(request));
      return reply.send({ success: true });
    }
  );

  // Leave household (self-removal; target route)
  fastify.delete(
    "/households/:id/leave",
    { preHandler: [userOnlyAuth] },
    async (request, reply) => {
      const userId = request.user!.userId;
      const { id } = idParamSchema.parse(request.params);
      await householdService.leaveHousehold(id, userId, actorCtxFor(request, id));
      return reply.send({ success: true });
    }
  );

  // Update a member's role (owner/admin only)
  fastify.patch(
    "/households/:householdId/members/:userId/role",
    { preHandler: [authMiddleware] },
    async (request, reply) => {
      const { householdId, userId: targetUserId } = memberRoleParamsSchema.parse(request.params);

      // Active-household route: the role attached by the auth middleware is the
      // caller's role in this household only because the ids match.
      assertActiveHousehold(householdId, request.householdId);

      const { role: newRole } = updateMemberRoleSchema.parse(request.body);

      const updated = await updateMemberRole(
        prisma,
        {
          householdId: request.householdId,
          callerRole: request.user!.role,
          targetUserId,
          newRole,
        },
        actorCtx(request)
      );
      return reply.send({ member: updated });
    }
  );

  // List member profiles for a household
  fastify.get(
    "/households/:id/member-profiles",
    { preHandler: [authMiddleware] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      assertActiveHousehold(id, request.householdId);
      const members = await memberService.listMembers(request.householdId);
      return reply.send({ members });
    }
  );

  // Create a new member profile (owner only)
  fastify.post(
    "/households/:id/member-profiles",
    { preHandler: [authMiddleware] },
    async (request, reply) => {
      const userId = request.user!.userId;
      const { id } = idParamSchema.parse(request.params);
      assertActiveHousehold(id, request.householdId);
      const data = createMemberSchema.parse(request.body);
      const member = await memberService.createMember(
        request.householdId,
        userId,
        data,
        actorCtx(request)
      );
      return reply.status(201).send({ member });
    }
  );

  // Update a member profile (owner only)
  fastify.patch(
    "/households/:id/member-profiles/:memberId",
    { preHandler: [authMiddleware] },
    async (request, reply) => {
      const userId = request.user!.userId;
      const { id, memberId } = memberParamsSchema.parse(request.params);
      assertActiveHousehold(id, request.householdId);
      const data = updateMemberSchema.parse(request.body);
      const member = await memberService.updateMember(
        request.householdId,
        userId,
        memberId,
        data,
        actorCtx(request)
      );
      return reply.send({ member });
    }
  );

  // Delete a member profile (owner only, with optional reassignment)
  fastify.delete(
    "/households/:id/member-profiles/:memberId",
    { preHandler: [authMiddleware] },
    async (request, reply) => {
      const userId = request.user!.userId;
      const { id, memberId } = memberParamsSchema.parse(request.params);
      assertActiveHousehold(id, request.householdId);
      const { reassignToMemberId } = deleteMemberSchema.parse(request.body ?? {});
      await memberService.deleteMember(
        request.householdId,
        userId,
        memberId,
        actorCtx(request),
        reassignToMemberId
      );
      return reply.send({ success: true });
    }
  );
}
