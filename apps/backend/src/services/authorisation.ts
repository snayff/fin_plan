import type { Member } from "@prisma/client";
import { prisma } from "../config/database.js";
import { AuthorizationError, NotFoundError } from "../utils/errors.js";

/**
 * Household authorisation: the one place that decides whether a user may act
 * on a household. Routes and services call these guards instead of querying
 * `member` and comparing roles themselves.
 *
 * Error rules (see docs/3. architecture/system/authorisation-model.md):
 *   - Not a member of the household → `NotFoundError("Household not found")`,
 *     identical to the household not existing, so callers outside a household
 *     learn nothing about it.
 *   - A member without the required role → `AuthorizationError` (403). The
 *     caller already knows the household exists, so this reveals nothing new.
 */

export type HouseholdRole = "owner" | "admin" | "member";

export const OWNER_ONLY: readonly HouseholdRole[] = ["owner"];
export const OWNER_OR_ADMIN: readonly HouseholdRole[] = ["owner", "admin"];

const HOUSEHOLD_NOT_FOUND = "Household not found";
const OWNER_OR_ADMIN_MESSAGE = "Only household owners or admins can perform this action";

function roleMessage(roles: readonly HouseholdRole[]): string {
  return roles.length === 1 && roles[0] === "owner"
    ? "Only household owners can perform this action"
    : OWNER_OR_ADMIN_MESSAGE;
}

/**
 * The household id in a URL must name the caller's active household (resolved
 * by `authMiddleware`). Data scoping still uses `req.householdId!`; this only
 * rejects a URL that names some other household, masked as not-found.
 */
export function assertActiveHousehold(
  urlHouseholdId: string,
  activeHouseholdId: string | undefined
): asserts activeHouseholdId is string {
  if (!activeHouseholdId || urlHouseholdId !== activeHouseholdId) {
    throw new NotFoundError(HOUSEHOLD_NOT_FOUND);
  }
}

/** Assert a role already resolved by the auth middleware is one of `roles`. */
export function assertRole(
  role: string,
  roles: readonly HouseholdRole[],
  message = roleMessage(roles)
): void {
  if (!(roles as readonly string[]).includes(role)) {
    throw new AuthorizationError(message);
  }
}

/** Middleware-resolved role check for owner-or-admin actions. */
export function assertOwnerOrAdmin(role: string): void {
  assertRole(role, OWNER_OR_ADMIN);
}

/**
 * Load the user's membership of `householdId`. Throws `NotFoundError` when the
 * user is not a member, whether or not the household exists.
 */
export async function requireMembership(householdId: string, userId: string): Promise<Member> {
  const member = await prisma.member.findFirst({ where: { householdId, userId } });
  if (!member) throw new NotFoundError(HOUSEHOLD_NOT_FOUND);
  return member;
}

/** Load the user's membership and assert its role is one of `roles`. */
export async function requireRole(
  householdId: string,
  userId: string,
  roles: readonly HouseholdRole[],
  message?: string
): Promise<Member> {
  const member = await requireMembership(householdId, userId);
  assertRole(member.role, roles, message);
  return member;
}

/**
 * Household capability matrix: an admin may make every household-level change
 * except deleting, exporting or overwriting the household, which stay owner-only.
 */
export function requireOwner(householdId: string, userId: string, message?: string) {
  return requireRole(householdId, userId, OWNER_ONLY, message);
}

export function requireOwnerOrAdmin(householdId: string, userId: string, message?: string) {
  return requireRole(householdId, userId, OWNER_OR_ADMIN, message);
}
