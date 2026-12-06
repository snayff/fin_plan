import type { FastifyRequest } from "fastify";
import type { ActorCtx } from "../services/audit.service";
import { AuthenticationError } from "../utils/errors";

/** Who is acting, without a household: for routes behind `userOnlyAuth`. */
export type ActorIdentity = Omit<ActorCtx, "householdId">;

export function actorIdentity(req: FastifyRequest): ActorIdentity {
  if (!req.user) {
    throw new AuthenticationError("Missing auth context — ensure an auth middleware runs first");
  }

  return {
    actorId: req.user.userId,
    actorName: req.user.name,
    ipAddress: req.ip,
    userAgent: req.headers["user-agent"],
  };
}

/** Audit context for the caller's active household (routes behind `authMiddleware`). */
export function actorCtx(req: FastifyRequest): ActorCtx {
  if (!req.householdId) {
    throw new AuthenticationError("Missing auth context — ensure authMiddleware runs first");
  }
  return { ...actorIdentity(req), householdId: req.householdId };
}

/**
 * Audit context for a named target household (switch, rename, leave, join).
 * The caller must have checked membership of `householdId` first.
 */
export function actorCtxFor(req: FastifyRequest, householdId: string): ActorCtx {
  return { ...actorIdentity(req), householdId };
}
