import { z } from "zod";
import { EMAIL_MAX, NAME_MAX, PASSWORD_MAX, idSchema } from "./common.schemas";

export const createHouseholdSchema = z.object({
  name: z.string().trim().min(1, "Household name is required").max(NAME_MAX),
});

export const renameHouseholdSchema = z.object({
  name: z.string().trim().min(1, "Household name is required").max(NAME_MAX),
});

export const createHouseholdInviteSchema = z.object({
  email: z.string().trim().max(EMAIL_MAX).email("A valid email address is required"),
  name: z.string().trim().min(1, "Name is required for the invited person").max(NAME_MAX),
  role: z.enum(["member", "admin"]).optional().default("member"),
});

export const acceptInviteSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(NAME_MAX),
  email: z.string().trim().max(EMAIL_MAX).email("A valid email address is required"),
  password: z
    .string()
    .min(12, "Password must be at least 12 characters long")
    .max(PASSWORD_MAX, "Password is too long"),
});

// role: only member or admin can be assigned — owner is immutable
// targetUserId comes from the URL param, not the body
export const updateMemberRoleSchema = z.object({
  role: z.enum(["member", "admin"]),
});

export const createMemberSchema = z.object({
  name: z.string().trim().min(1, "Member name is required").max(NAME_MAX),
  dateOfBirth: z.string().datetime().nullable().optional(),
  retirementYear: z.number().int().min(2000).max(2100).nullable().optional(),
});

export const updateMemberSchema = z.object({
  name: z.string().trim().min(1, "Member name is required").max(NAME_MAX).optional(),
  dateOfBirth: z.string().datetime().nullable().optional(),
  retirementYear: z.number().int().min(2000).max(2100).nullable().optional(),
});

export const deleteMemberSchema = z.object({
  reassignToMemberId: idSchema.optional(),
});

// ─── Route params ────────────────────────────────────────────────────────────

/** `/households/:id/members/:memberId` and `/member-profiles/:memberId`. */
export const memberParamsSchema = z.object({ id: idSchema, memberId: idSchema });
/** `/households/:id/invites/:inviteId`. */
export const inviteParamsSchema = z.object({ id: idSchema, inviteId: idSchema });
/** `/households/:householdId/members/:userId/role`. */
export const memberRoleParamsSchema = z.object({ householdId: idSchema, userId: idSchema });

/**
 * Invite-token route param. Tokens are 32-byte hex strings (64 chars); bounding
 * the param means a malformed token yields a consistent 400 rather than an
 * unbounded string flowing into the token-hash lookup.
 */
export const inviteTokenParamsSchema = z.object({
  token: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9._-]+$/),
});

export type CreateHouseholdInput = z.infer<typeof createHouseholdSchema>;
export type RenameHouseholdInput = z.infer<typeof renameHouseholdSchema>;
export type CreateHouseholdInviteInput = z.infer<typeof createHouseholdInviteSchema>;
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;
export type CreateMemberInput = z.infer<typeof createMemberSchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
export type DeleteMemberInput = z.infer<typeof deleteMemberSchema>;
