import type { FastifyInstance } from "fastify";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { forecastService } from "../services/forecast.service.js";
import { defineRoute } from "../lib/define-route.js";

export async function forecastRoutes(fastify: FastifyInstance) {
  defineRoute(
    fastify,
    "GET /api/forecast",
    { preHandler: [authMiddleware] },
    async ({ req, query }) => forecastService.getProjections(req.householdId!, query.horizonYears)
  );
}
