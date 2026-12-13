import type { FastifyInstance } from "fastify";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { cashflowService } from "../services/cashflow.service.js";
import { actorCtx } from "../lib/actor-ctx.js";
import { defineRoute } from "../lib/define-route.js";

export async function cashflowRoutes(fastify: FastifyInstance) {
  const pre = { preHandler: [authMiddleware] };

  // Reads can be heavy (projection arithmetic across up to 24 months) — rate
  // limit them to prevent CPU exhaustion from a single authenticated client.
  const preRead = {
    ...pre,
    config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
  };

  const preMutation = {
    ...pre,
    config: { rateLimit: { max: 30, timeWindow: "15 minutes" } },
  };

  // ─── Projection ───────────────────────────────────────────────────────────

  defineRoute(fastify, "GET /api/cashflow/projection", preRead, async ({ req, query }) =>
    cashflowService.getProjection(req.householdId!, query)
  );

  defineRoute(fastify, "GET /api/cashflow/month", preRead, async ({ req, query }) =>
    cashflowService.getMonthDetail(req.householdId!, query.year, query.month)
  );

  defineRoute(fastify, "GET /api/cashflow/shortfall", preRead, async ({ req, query }) =>
    cashflowService.getShortfallItems(req.householdId!, query)
  );

  // ─── Linkable accounts ────────────────────────────────────────────────────

  defineRoute(fastify, "GET /api/cashflow/linkable-accounts", pre, async ({ req }) =>
    cashflowService.listLinkableAccounts(req.householdId!)
  );

  defineRoute(
    fastify,
    "PATCH /api/cashflow/linkable-accounts/:accountId",
    preMutation,
    async ({ req, params, body }) =>
      cashflowService.updateAccountCashflowLink(
        req.householdId!,
        params.accountId,
        body.isCashflowLinked,
        actorCtx(req)
      )
  );

  defineRoute(
    fastify,
    "POST /api/cashflow/linkable-accounts/bulk",
    preMutation,
    async ({ req, body }) =>
      cashflowService.bulkUpdateLinkedAccounts(req.householdId!, body, actorCtx(req))
  );
}
