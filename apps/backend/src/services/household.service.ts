import { createHash, randomBytes } from "crypto";
import type { PrismaClient } from "@prisma/client";
import { prisma } from "../config/database.js";
import { hashPassword, MAX_PASSWORD_LENGTH } from "../utils/password.js";
import { subcategoryService } from "./subcategory.service.js";
import { authService, toPublicUser, REGISTRATION_FAILED } from "./auth.service.js";
import type { AuthResponse, SessionOptions } from "./auth.service.js";
import {
  assertOwnerOrAdmin,
  requireMembership,
  requireOwner,
  requireOwnerOrAdmin,
} from "./authorisation.js";
import {
  NotFoundError,
  AuthorizationError,
  ConflictError,
  ValidationError,
  isUniqueConstraintError,
} from "../utils/errors.js";
import { audited, auditEventTx, computeDiff } from "./audit.service.js";
import type { ActorCtx } from "./audit.service.js";
import type { ActorIdentity } from "../lib/actor-ctx.js";
import { AuditAction } from "@finplan/shared";

const INVITE_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours

function normalizeEmail(email?: string | null): string | null {
  if (!email) return null;
  const normalized = email.trim().toLowerCase();
  return normalized || null;
}

function generateInviteToken(): string {
  return randomBytes(32).toString("hex");
}

function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

type UpdateMemberRoleParams = {
  householdId: string;
  /**
   * Caller's role in `householdId`, resolved by the auth middleware. The calling
   * route must be active-household-scoped (verify the route param matches
   * `request.householdId`) so this role is the caller's role for this household.
   */
  callerRole: string;
  targetUserId: string;
  newRole: "member" | "admin";
};

export async function updateMemberRole(
  { householdId, callerRole, targetUserId, newRole }: UpdateMemberRoleParams,
  ctx: ActorCtx,
  db: PrismaClient = prisma
) {
  // The caller's membership + role are already resolved by the auth middleware;
  // only the target still needs a lookup.
  const target = await db.member.findFirst({
    where: { householdId, userId: targetUserId },
  });

  if (!target) throw new NotFoundError("Member not found");

  // Cannot change owner role
  if (target.role === "owner") {
    throw new AuthorizationError("Cannot change the role of a household owner");
  }

  // Admin cannot act on another admin
  if (callerRole === "admin" && target.role === "admin") {
    throw new AuthorizationError("Admins cannot change the role of another admin");
  }

  // Admin cannot demote — only promote
  if (callerRole === "admin" && newRole === "member") {
    throw new AuthorizationError("Admins can only promote members, not demote");
  }

  // Must be owner or admin
  assertOwnerOrAdmin(callerRole);

  return audited({
    db: prisma,
    ctx,
    action: AuditAction.UPDATE_MEMBER_ROLE,
    resource: "household-member",
    resourceId: targetUserId,
    beforeFetch: async (tx) =>
      tx.member.findFirst({
        where: { householdId, userId: targetUserId },
      }) as Promise<Record<string, unknown> | null>,
    mutation: async (tx) =>
      tx.member.update({
        where: { id: target.id },
        data: { role: newRole },
      }),
  });
}

/**
 * After a user leaves `householdId`, point their active household at another
 * membership (or none) if it was the one they left. Runs on the caller's
 * transaction client so it commits with the membership delete.
 */
async function repointActiveHousehold(
  tx: PrismaClient,
  userId: string,
  householdId: string
): Promise<void> {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { activeHouseholdId: true },
  });
  if (user?.activeHouseholdId !== householdId) return;
  const otherMembership = await tx.member.findFirst({
    where: { userId },
    orderBy: { joinedAt: "asc" },
  });
  await tx.user.update({
    where: { id: userId },
    data: { activeHouseholdId: otherMembership?.householdId ?? null },
  });
}

export const householdService = {
  // ─── Household CRUD ────────────────────────────────────────────────────────

  async createHousehold(userId: string, name: string, actor: ActorIdentity) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    });

    // All five writes (household → member → settings → seeded subcategories →
    // user.activeHouseholdId) must commit together; a failure midway used to
    // leave a half-built household behind (#135).
    try {
      return await prisma.$transaction(async (tx) => {
        const household = await tx.household.create({ data: { name } });
        await tx.member.create({
          data: {
            householdId: household.id,
            userId,
            name: user?.name ?? "Owner",
            role: "owner",
          },
        });
        await tx.householdSettings.create({ data: { householdId: household.id } });
        await subcategoryService.seedDefaults(household.id, tx);
        await tx.user.update({
          where: { id: userId },
          data: { activeHouseholdId: household.id },
        });
        // The caller has no household context yet (user-only auth), so the
        // audit row is filed under the household just created.
        // durable: committed atomically with the surrounding $transaction
        await auditEventTx(tx, {
          ...actor,
          householdId: household.id,
          action: AuditAction.CREATE_HOUSEHOLD,
          resource: "household",
          resourceId: household.id,
          changes: computeDiff(null, household as unknown as Record<string, unknown>, "household"),
        });
        return household;
      });
    } catch (err: unknown) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictError("A member with that name already exists in this household");
      }
      throw err;
    }
  },

  async getUserHouseholds(userId: string) {
    return prisma.member.findMany({
      where: { userId },
      include: {
        household: {
          include: {
            _count: { select: { memberProfiles: true } },
          },
        },
      },
      orderBy: { joinedAt: "asc" },
    });
  },

  async switchHousehold(userId: string, householdId: string, ctx: ActorCtx) {
    await requireMembership(householdId, userId);
    const select = { activeHouseholdId: true } as const;
    await audited({
      db: prisma,
      ctx,
      action: AuditAction.SWITCH_HOUSEHOLD,
      resource: "household",
      resourceId: householdId,
      beforeFetch: async (tx) => tx.user.findUnique({ where: { id: userId }, select }),
      mutation: async (tx) =>
        tx.user.update({ where: { id: userId }, data: { activeHouseholdId: householdId }, select }),
    });
  },

  async getHouseholdDetails(householdId: string, requestingUserId: string) {
    await requireMembership(householdId, requestingUserId);

    return prisma.household.findUnique({
      where: { id: householdId },
      include: {
        memberProfiles: {
          include: {
            user: { select: { id: true, name: true, email: true } },
          },
          orderBy: { joinedAt: "asc" },
        },
        invites: {
          where: { usedAt: null, expiresAt: { gt: new Date() } },
          orderBy: { createdAt: "desc" },
        },
      },
    });
  },

  async renameHousehold(householdId: string, callerUserId: string, name: string, ctx: ActorCtx) {
    await requireOwnerOrAdmin(householdId, callerUserId);

    return audited({
      db: prisma,
      ctx,
      action: AuditAction.UPDATE_HOUSEHOLD,
      resource: "household",
      resourceId: householdId,
      beforeFetch: async (tx) =>
        tx.household.findUnique({ where: { id: householdId } }) as Promise<Record<
          string,
          unknown
        > | null>,
      mutation: async (tx) => tx.household.update({ where: { id: householdId }, data: { name } }),
    });
  },

  // ─── Members ───────────────────────────────────────────────────────────────

  async removeMember(householdId: string, callerUserId: string, memberId: string, ctx: ActorCtx) {
    const caller = await requireOwnerOrAdmin(householdId, callerUserId);
    const target = await prisma.member.findUnique({ where: { id: memberId } });
    if (!target || target.householdId !== householdId) {
      throw new NotFoundError("Member not found");
    }
    if (target.userId === callerUserId) {
      throw new ValidationError("You cannot remove yourself. Use 'Leave household' instead.");
    }
    // The owner is never removable by another member; ownership is only
    // relinquished by leaving. This also stops an admin from removing the owner.
    if (target.role === "owner") {
      throw new AuthorizationError("The household owner cannot be removed");
    }
    // Admins cannot act on a peer admin (mirrors the role-change rules).
    if (caller.role === "admin" && target.role === "admin") {
      throw new AuthorizationError("Admins cannot remove another admin");
    }

    await audited({
      db: prisma,
      ctx,
      action: AuditAction.REMOVE_MEMBER,
      resource: "household-member",
      resourceId: memberId,
      beforeFetch: async (tx) =>
        tx.member.findUnique({ where: { id: memberId } }) as Promise<Record<
          string,
          unknown
        > | null>,
      mutation: async (tx) => {
        const deleted = await tx.member.delete({ where: { id: memberId } });
        // A linked user who had this household active moves to another one.
        if (target.userId) await repointActiveHousehold(tx, target.userId, householdId);
        return deleted;
      },
      deletes: true,
    });
  },

  async leaveHousehold(householdId: string, userId: string, ctx: ActorCtx) {
    const member = await requireMembership(householdId, userId);

    if (member.role === "owner") {
      const ownerCount = await prisma.member.count({
        where: { householdId, role: "owner" },
      });
      if (ownerCount <= 1) {
        throw new ValidationError("You are the sole owner of this household and cannot leave");
      }
    }

    await audited({
      db: prisma,
      ctx,
      action: AuditAction.LEAVE_HOUSEHOLD,
      resource: "household-member",
      resourceId: member.id,
      beforeFetch: async (tx) =>
        tx.member.findUnique({ where: { id: member.id } }) as Promise<Record<
          string,
          unknown
        > | null>,
      mutation: async (tx) => {
        const deleted = await tx.member.delete({ where: { id: member.id } });
        await repointActiveHousehold(tx, userId, householdId);
        return deleted;
      },
      deletes: true,
    });
  },

  // ─── Invites ───────────────────────────────────────────────────────────────

  async inviteMember(
    householdId: string,
    ownerUserId: string,
    email: string,
    name: string,
    role: "member" | "admin" = "member",
    ctx: ActorCtx
  ) {
    await requireOwnerOrAdmin(householdId, ownerUserId);

    const household = await prisma.household.findUnique({ where: { id: householdId } });
    if (!household) throw new NotFoundError("Household not found");

    const normalizedEmail = normalizeEmail(email)!;
    const trimmedName = name.trim();

    const existingMember = await prisma.member.findFirst({
      where: {
        householdId,
        user: { email: normalizedEmail },
      },
    });

    if (existingMember) {
      throw new ConflictError("A user with this email is already a member of this household");
    }

    const existingInvite = await prisma.householdInvite.findFirst({
      where: {
        householdId,
        email: normalizedEmail,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });

    if (existingInvite) {
      throw new ConflictError("An active invite already exists for this email");
    }

    const rawToken = generateInviteToken();
    const tokenHash = hashInviteToken(rawToken);
    const expiresAt = new Date(Date.now() + INVITE_EXPIRY_MS);

    try {
      await audited({
        db: prisma,
        ctx,
        action: AuditAction.INVITE_MEMBER,
        resource: "household-invite",
        resourceId: tokenHash,
        beforeFetch: async () => null,
        // Inviting immediately creates a placeholder member (userId null) so the
        // invited person shows in the roster right away; the invite links to it
        // via memberId, and acceptance/join sets userId on this same row.
        mutation: async (tx) => {
          const placeholder = await tx.member.create({
            data: {
              householdId,
              userId: null,
              name: trimmedName,
              role,
            },
          });
          return tx.householdInvite.create({
            data: {
              householdId,
              email: normalizedEmail,
              tokenHash,
              expiresAt,
              createdByUserId: ownerUserId,
              intendedRole: role,
              memberId: placeholder.id,
            },
          });
        },
      });
    } catch (err: unknown) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictError("A member with that name already exists in this household");
      }
      throw err;
    }

    return { token: rawToken, email: normalizedEmail };
  },

  async cancelInvite(householdId: string, callerUserId: string, inviteId: string, ctx: ActorCtx) {
    await requireOwnerOrAdmin(householdId, callerUserId);

    const invite = await prisma.householdInvite.findUnique({ where: { id: inviteId } });
    if (!invite || invite.householdId !== householdId) throw new NotFoundError("Invite not found");

    await audited({
      db: prisma,
      ctx,
      action: AuditAction.CANCEL_INVITE,
      resource: "household-invite",
      resourceId: inviteId,
      beforeFetch: async (tx) =>
        tx.householdInvite.findUnique({ where: { id: inviteId } }) as Promise<Record<
          string,
          unknown
        > | null>,
      mutation: async (tx) => tx.householdInvite.delete({ where: { id: inviteId } }),
      deletes: true,
    });
  },

  // ─── Invite acceptance ─────────────────────────────────────────────────────

  async validateInviteToken(token: string) {
    const tokenHash = hashInviteToken(token);
    const invite = await prisma.householdInvite.findUnique({
      where: { tokenHash },
      include: { household: { select: { id: true, name: true } } },
    });

    if (!invite) throw new NotFoundError("Invalid invitation link");
    if (invite.usedAt) throw new ValidationError("This invitation has already been used");
    if (invite.expiresAt < new Date()) throw new ValidationError("This invitation has expired");

    return invite;
  },

  /**
   * New user accepts an invite — creates account + joins household, then
   * starts a session through `authService.issueSession`, the same path as
   * login and register. The invite flow keeps a persistent (remembered)
   * session, matching the cookie the route sets.
   */
  async acceptInvite(
    token: string,
    newUser: { name: string; email: string; password: string },
    requestCtx: Omit<SessionOptions, "rememberMe">
  ): Promise<AuthResponse> {
    const invite = await this.validateInviteToken(token);
    const normalizedEmail = normalizeEmail(newUser.email);

    // Validate password (mirrors authService rules)
    if (newUser.password.length < 12) {
      throw new ValidationError("Password must be at least 12 characters long");
    }
    if (newUser.password.length > MAX_PASSWORD_LENGTH) {
      throw new ValidationError(`Password must be at most ${MAX_PASSWORD_LENGTH} characters long`);
    }

    if (normalizedEmail !== invite.email) {
      throw new ValidationError("This invite must be used with the invited email address");
    }

    // Hash before the existence check so both outcomes cost the same, and
    // fail with the generic registration error so the response never
    // confirms that an account exists for this email.
    const passwordHash = await hashPassword(newUser.password);

    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail! },
    });
    if (existingUser) {
      throw new ValidationError(
        `${REGISTRATION_FAILED}. If you already have an account, sign in instead.`
      );
    }

    // Create user + personal household in a transaction
    const { user } = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: normalizedEmail!,
          passwordHash,
          name: newUser.name,
          preferences: {
            currency: "GBP",
            dateFormat: "DD/MM/YYYY",
            theme: "dark",
            defaultInflationRate: 2.5,
          },
        },
      });

      // Personal household
      const personal = await tx.household.create({
        data: {
          name: `${newUser.name}'s Household`,
        },
      });
      try {
        await tx.member.create({
          data: {
            householdId: personal.id,
            userId: created.id,
            name: newUser.name,
            role: "owner",
          },
        });
      } catch (err: unknown) {
        if (isUniqueConstraintError(err)) {
          throw new ConflictError("A member with that name already exists in this household");
        }
        throw err;
      }
      await tx.householdSettings.create({ data: { householdId: personal.id } });
      // Seed the personal household's subcategories inside the transaction so
      // the whole personal household is atomic (#135).
      await subcategoryService.seedDefaults(personal.id, tx);

      // Join the invited household and set it as active. New invites carry a
      // placeholder member (created at invite time) — link the new user to it
      // rather than creating a duplicate. Legacy invites with no placeholder
      // fall back to creating the member.
      try {
        if (invite.memberId) {
          await tx.member.update({
            where: { id: invite.memberId },
            data: { userId: created.id },
          });
        } else {
          await tx.member.create({
            data: {
              householdId: invite.householdId,
              userId: created.id,
              name: newUser.name,
              role: invite.intendedRole ?? "member",
            },
          });
        }
      } catch (err: unknown) {
        if (isUniqueConstraintError(err)) {
          throw new ConflictError("A member with that name already exists in this household");
        }
        throw err;
      }

      const updated = await tx.user.update({
        where: { id: created.id },
        data: { activeHouseholdId: invite.householdId },
      });

      // Mark invite used
      await tx.householdInvite.update({
        where: { id: invite.id },
        data: { usedAt: new Date() },
      });

      // Audit the acceptance — actor is the newly created user
      // durable: committed atomically with the surrounding $transaction
      await auditEventTx(tx, {
        householdId: invite.householdId,
        actorId: created.id,
        actorName: newUser.name,
        ipAddress: requestCtx.ipAddress,
        userAgent: requestCtx.userAgent,
        action: AuditAction.ACCEPT_INVITE,
        resource: "household-invite",
        resourceId: invite.id,
        changes: [],
      });

      return { user: updated };
    });

    const tokens = await authService.issueSession(user, { ...requestCtx, rememberMe: true });
    return { user: toPublicUser(user), ...tokens };
  },

  /**
   * Existing logged-in user joins a household via invite. Runs under
   * user-only auth (the user may have no active household yet), so the audit
   * context is built here for the invited household.
   */
  async joinViaInvite(token: string, existingUserId: string, actor: ActorIdentity) {
    const invite = await this.validateInviteToken(token);

    const user = await prisma.user.findUnique({ where: { id: existingUserId } });
    if (!user) throw new NotFoundError("User not found");

    if (normalizeEmail(user.email) !== invite.email) {
      throw new ValidationError(
        "This invite is for a different email address. Please sign in with the invited account."
      );
    }

    const existing = await prisma.member.findFirst({
      where: { householdId: invite.householdId, userId: existingUserId },
    });
    if (existing) throw new ConflictError("You are already a member of this household");

    try {
      await audited({
        db: prisma,
        ctx: { ...actor, householdId: invite.householdId },
        action: AuditAction.JOIN_VIA_INVITE,
        resource: "household-member",
        resourceId: existingUserId,
        beforeFetch: async () => null,
        // New invites carry a placeholder member — link the joining user to it
        // rather than creating a duplicate. Legacy invites fall back to create.
        mutation: async (tx) => {
          const member = invite.memberId
            ? await tx.member.update({
                where: { id: invite.memberId },
                data: { userId: existingUserId },
              })
            : await tx.member.create({
                data: {
                  householdId: invite.householdId,
                  userId: existingUserId,
                  name: user.name,
                  role: invite.intendedRole ?? "member",
                },
              });
          await tx.user.update({
            where: { id: existingUserId },
            data: { activeHouseholdId: invite.householdId },
          });
          await tx.householdInvite.update({
            where: { id: invite.id },
            data: { usedAt: new Date() },
          });
          return member;
        },
      });
    } catch (err: unknown) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictError("A member with that name already exists in this household");
      }
      throw err;
    }

    return invite.household;
  },

  async delete(householdId: string, ctx: ActorCtx) {
    await requireOwner(householdId, ctx.actorId);
    return prisma.$transaction(async (tx) => {
      const [members, assets, accounts, snapshots, goals] = await Promise.all([
        tx.member.count({ where: { householdId } }),
        tx.asset.count({ where: { householdId } }),
        tx.account.count({ where: { householdId } }),
        tx.snapshot.count({ where: { householdId } }),
        tx.purchaseItem.count({ where: { householdId } }),
      ]);

      // Waterfall item ids are needed up front: history and amount-period rows
      // reference items polymorphically (itemType/itemId) without a FK, so they
      // can only be removed by id.
      const [incomeItems, committedItems, discretionaryItems] = await Promise.all([
        tx.incomeSource.findMany({ where: { householdId }, select: { id: true } }),
        tx.committedItem.findMany({ where: { householdId }, select: { id: true } }),
        tx.discretionaryItem.findMany({ where: { householdId }, select: { id: true } }),
      ]);

      // durable: committed atomically with the surrounding $transaction
      await auditEventTx(tx, {
        householdId: ctx.householdId,
        actorId: ctx.actorId,
        actorName: ctx.actorName,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
        action: AuditAction.DELETE_HOUSEHOLD,
        resource: "household",
        resourceId: householdId,
        metadata: {
          cascaded: {
            members,
            assets,
            accounts,
            income: incomeItems.length,
            committed: committedItems.length,
            discretionary: discretionaryItems.length,
            snapshots,
            goals,
          },
        },
      });

      // Remove every household-scoped row. Most of these tables carry a plain
      // householdId column without a FK to households, so deleting the
      // household row alone would leave them behind. Order matters: waterfall
      // items reference subcategories with ON DELETE RESTRICT, so items go
      // before subcategories.
      const itemIds = [
        ...incomeItems.map((i) => i.id),
        ...committedItems.map((i) => i.id),
        ...discretionaryItems.map((i) => i.id),
      ];
      if (itemIds.length > 0) {
        await tx.itemAmountPeriod.deleteMany({ where: { itemId: { in: itemIds } } });
        await tx.waterfallHistory.deleteMany({ where: { itemId: { in: itemIds } } });
      }
      await tx.incomeSource.deleteMany({ where: { householdId } });
      await tx.committedItem.deleteMany({ where: { householdId } });
      await tx.discretionaryItem.deleteMany({ where: { householdId } });
      await tx.subcategory.deleteMany({ where: { householdId } });

      // Planner & gifts (allocations cascade from persons/events, but are
      // deleted explicitly so this list stays the full household-scope set)
      await tx.giftAllocation.deleteMany({ where: { householdId } });
      await tx.giftPerson.deleteMany({ where: { householdId } });
      await tx.giftEvent.deleteMany({ where: { householdId } });
      await tx.giftPlannerSettings.deleteMany({ where: { householdId } });
      await tx.giftRolloverDismissal.deleteMany({ where: { householdId } });
      await tx.purchaseItem.deleteMany({ where: { householdId } });
      await tx.plannerYearBudget.deleteMany({ where: { householdId } });

      // Snapshots, wizard sessions and settings
      await tx.snapshot.deleteMany({ where: { householdId } });
      await tx.reviewSession.deleteMany({ where: { householdId } });
      await tx.householdSettings.deleteMany({ where: { householdId } });

      // Users whose active household this is move to their earliest other
      // membership, so nobody (members of other households included) is left
      // with a null pointer. Users with no other membership go to null.
      const displaced = await tx.user.findMany({
        where: { activeHouseholdId: householdId },
        select: {
          id: true,
          memberProfiles: {
            where: { householdId: { not: householdId } },
            orderBy: { joinedAt: "asc" },
            take: 1,
            select: { householdId: true },
          },
        },
      });
      for (const user of displaced) {
        await tx.user.update({
          where: { id: user.id },
          data: { activeHouseholdId: user.memberProfiles[0]?.householdId ?? null },
        });
      }

      // The household row cascades the FK-linked rows: members, invites,
      // assets/accounts (and their balances), and import backups. Audit logs
      // are retained with householdId set to null.
      await tx.household.delete({ where: { id: householdId } });
    });
  },
};
