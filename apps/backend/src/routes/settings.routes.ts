import type { FastifyInstance } from "fastify";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { settingsService } from "../services/settings.service.js";
import { touchesGrowthRates } from "@finplan/shared";
import { actorCtx } from "../lib/actor-ctx.js";
import { defineRoute } from "../lib/define-route.js";
import { assertOwnerOrAdmin } from "../services/authorisation.js";

export async function settingsRoutes(fastify: FastifyInstance) {
  const pre = { preHandler: [authMiddleware] };

  defineRoute(fastify, "GET /api/settings", pre, async ({ req }) =>
    settingsService.getSettings(req.householdId!)
  );

  defineRoute(fastify, "PATCH /api/settings", pre, async ({ req, body }) => {
    // Growth rates are owner/admin only. This route is active-household-scoped,
    // so the role the auth middleware attached is the caller's role here.
    if (touchesGrowthRates(body)) assertOwnerOrAdmin(req.user!.role);
    return settingsService.updateSettings(req.householdId!, body, actorCtx(req));
  });
}
