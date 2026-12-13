import type { FastifyInstance } from "fastify";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { querySecurityActivity } from "../services/security-activity.service.js";
import { defineRoute } from "../lib/define-route.js";

export async function securityActivityRoutes(app: FastifyInstance) {
  defineRoute(
    app,
    "GET /api/security-activity",
    { preHandler: [authMiddleware] },
    async ({ req, query }) => querySecurityActivity({ userId: req.user!.userId, ...query })
  );
}
