import type { FastifyRequest, FastifyReply } from "fastify";
import { verifyAccessToken, type JwtPayload } from "../utils/jwt";
import { isTokenBlacklisted } from "../utils/tokenBlacklist";
import { AuthenticationError } from "../utils/errors";
import { prisma } from "../config/database";

/**
 * Verified access-token payloads, cached per request so the rate-limit key
 * generator (app.ts) and the auth middleware verify the JWT only once.
 * A WeakMap keeps the cache off the request type and frees it with the request.
 */
const verifiedPayloads = new WeakMap<FastifyRequest, JwtPayload>();

/**
 * Parse the `Authorization: Bearer <token>` header and verify the JWT, at most
 * once per request. Throws `AuthenticationError` for a missing or malformed
 * header; signature/expiry failures propagate from `verifyAccessToken`.
 */
export function verifiedAccessTokenPayload(request: FastifyRequest): JwtPayload {
  const cached = verifiedPayloads.get(request);
  if (cached) return cached;

  const authHeader = request.headers.authorization;
  if (!authHeader) {
    throw new AuthenticationError("No authorization token provided");
  }

  const [bearer, token] = authHeader.split(" ");
  if (bearer !== "Bearer" || !token) {
    throw new AuthenticationError("Invalid authorization format. Use: Bearer <token>");
  }

  const payload = verifyAccessToken(token);
  verifiedPayloads.set(request, payload);
  return payload;
}

type Membership = { householdId: string; role: string; joinedAt: Date };

function earliestMembership(memberships: Membership[]): Membership | undefined {
  return [...memberships].sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime())[0];
}

/**
 * Shared first half of both auth middlewares: verify the token, then run the
 * revocation check and the user read together (they are independent), and
 * resolve the user's active membership.
 *
 * The active household pointer can be null (new registration, or a deleted
 * household's FK set null) or stale (removed from that household). Either way
 * it is repaired to the earliest remaining membership, or null when there is
 * none, so the user never sits in a dead-end state. One live read, no caching,
 * so role and revocation changes apply immediately.
 */
async function authenticate(request: FastifyRequest) {
  const payload = verifiedAccessTokenPayload(request);

  if (!payload.userId || typeof payload.userId !== "string") {
    throw new AuthenticationError("Invalid token payload");
  }

  const [revoked, user] = await Promise.all([
    payload.jti ? isTokenBlacklisted(payload.jti) : Promise.resolve(false),
    prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        email: true,
        name: true,
        activeHouseholdId: true,
        memberProfiles: {
          select: { householdId: true, role: true, joinedAt: true },
        },
      },
    }),
  ]);

  if (revoked) {
    throw new AuthenticationError("Token has been revoked");
  }

  if (!user) {
    throw new AuthenticationError("User not found");
  }

  const active = user.activeHouseholdId
    ? user.memberProfiles.find((m) => m.householdId === user.activeHouseholdId)
    : undefined;

  if (!active) {
    const next = earliestMembership(user.memberProfiles)?.householdId ?? null;
    if (next !== user.activeHouseholdId) {
      await prisma.user.update({
        where: { id: user.id },
        data: { activeHouseholdId: next },
      });
    }
  }

  request.user = {
    userId: user.id,
    email: user.email,
    name: user.name ?? "",
    role: active?.role ?? "",
  };

  return { active, wasStale: !active && user.activeHouseholdId !== null };
}

function rethrowAsAuthError(error: unknown): never {
  if (error instanceof AuthenticationError) {
    throw error;
  }
  throw new AuthenticationError("Invalid or expired token");
}

/**
 * Household-scoped auth: verify the JWT and attach `request.user` (with the
 * caller's role) and `request.householdId` from the user's active household.
 *
 * Zero Trust: membership of the active household is re-checked on every
 * request. When the pointer is null or stale it is repaired (see
 * `authenticate`) and this request is still rejected, so a request aimed at
 * one household never silently lands in another. The client refreshes and
 * re-reads `/me` to pick up the repaired household.
 */
export async function authMiddleware(request: FastifyRequest, _reply: FastifyReply) {
  try {
    const { active, wasStale } = await authenticate(request);

    if (!active) {
      throw new AuthenticationError(
        wasStale ? "No longer a member of this household" : "No active household"
      );
    }

    request.householdId = active.householdId;
  } catch (error) {
    // Never leave a half-populated request behind on failure.
    request.user = undefined;
    rethrowAsAuthError(error);
  }
}

/**
 * User-scoped auth: verify the JWT and user only. Use for routes that act on
 * the user rather than a household (logout, password, sessions, listing,
 * creating and switching households, joining via invite). A user with no
 * household passes; `request.householdId` is never set.
 */
export async function userOnlyAuth(request: FastifyRequest, _reply: FastifyReply) {
  try {
    await authenticate(request);
    // Household role is meaningless without a household in scope.
    request.user!.role = "";
  } catch (error) {
    request.user = undefined;
    rethrowAsAuthError(error);
  }
}

/**
 * Type augmentation for Fastify request
 */
declare module "fastify" {
  interface FastifyRequest {
    user?: {
      userId: string;
      email: string;
      name: string;
      role: string;
    };
    householdId?: string;
  }
}
