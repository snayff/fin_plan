import type { FastifyInstance } from "fastify";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { searchService } from "../services/search.service.js";
import { defineRoute } from "../lib/define-route.js";

export async function searchRoutes(fastify: FastifyInstance) {
  defineRoute(
    fastify,
    "GET /api/search",
    { preHandler: [authMiddleware] },
    async ({ req, query }) => searchService.search(req.householdId!, query.q)
  );
}
