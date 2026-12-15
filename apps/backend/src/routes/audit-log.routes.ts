import type { FastifyInstance, FastifyRequest } from "fastify";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { queryAuditLog } from "../services/audit-log.service.js";
import { assertOwnerOrAdmin } from "../services/authorisation.js";
import { defineRoute } from "../lib/define-route.js";

// The auth middleware has already resolved the caller's role for the active
// household (this route is active-household-scoped via req.householdId), so use
// it directly rather than issuing a fresh member lookup. It runs as a
// preHandler, before the query is validated, so a non-admin always gets 403.
const ownerOrAdmin = async (req: FastifyRequest) => assertOwnerOrAdmin(req.user!.role);

export async function auditLogRoutes(app: FastifyInstance) {
  defineRoute(
    app,
    "GET /api/audit-log",
    { preHandler: [authMiddleware, ownerOrAdmin] },
    async ({ req, query }) => queryAuditLog({ householdId: req.householdId!, ...query })
  );
}
