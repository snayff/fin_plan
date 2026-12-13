import type { FastifyInstance } from "fastify";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { exportService } from "../services/export.service.js";
import { importService } from "../services/import.service.js";
import { actorCtx } from "../lib/actor-ctx.js";
import { defineRoute } from "../lib/define-route.js";

const FIVE_MB = 5 * 1024 * 1024;

export async function exportImportRoutes(fastify: FastifyInstance) {
  // Export household data (owner only — enforced inside exportService)
  defineRoute(
    fastify,
    "GET /api/households/export",
    {
      preHandler: [authMiddleware],
      config: {
        rateLimit: { max: 10, timeWindow: "1 hour" },
      },
    },
    async ({ req }) =>
      exportService.exportHousehold(req.householdId!, req.user!.userId, actorCtx(req))
  );

  // Import household data
  // - overwrite mode: owner-of-target check enforced inside importService
  // - create_new mode: any authenticated user can create a fresh household
  defineRoute(
    fastify,
    "POST /api/households/import",
    {
      preHandler: [authMiddleware],
      bodyLimit: FIVE_MB,
      config: {
        rateLimit: { max: 10, timeWindow: "1 hour" },
      },
    },
    async ({ req, query, body }) =>
      importService.importHousehold(
        req.householdId!,
        req.user!.userId,
        body,
        query.mode,
        actorCtx(req)
      )
  );

  // Validate import file (no write, stateless)
  defineRoute(
    fastify,
    "POST /api/households/validate-import",
    {
      preHandler: [authMiddleware],
      bodyLimit: FIVE_MB,
      config: {
        rateLimit: { max: 30, timeWindow: "1 hour" },
      },
    },
    async ({ body }) => importService.validateImportData(body)
  );
}
