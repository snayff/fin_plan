import type { FastifyInstance } from "fastify";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { assetsService } from "../services/assets.service.js";
import { actorCtx } from "../lib/actor-ctx.js";
import { defineRoute } from "../lib/define-route.js";

export async function assetsRoutes(fastify: FastifyInstance) {
  const pre = { preHandler: [authMiddleware] };

  // Summary
  defineRoute(fastify, "GET /api/assets/summary", pre, async ({ req }) =>
    assetsService.getSummary(req.householdId!)
  );

  // ── Assets ────────────────────────────────────────────────────────────────

  defineRoute(fastify, "GET /api/assets/assets/:type", pre, async ({ req, params, query }) =>
    assetsService.listAssetsByType(req.householdId!, params.type, {
      includeDisposed: query.disposed,
    })
  );

  defineRoute(fastify, "POST /api/assets/assets", pre, async ({ req, reply, body }) => {
    const asset = await assetsService.createAsset(req.householdId!, body, actorCtx(req));
    return reply.status(201).send(asset);
  });

  defineRoute(fastify, "PATCH /api/assets/assets/:id", pre, async ({ req, params, body }) =>
    assetsService.updateAsset(req.householdId!, params.id, body, actorCtx(req))
  );

  defineRoute(fastify, "DELETE /api/assets/assets/:id", pre, async ({ req, reply, params }) => {
    await assetsService.deleteAsset(req.householdId!, params.id, actorCtx(req));
    return reply.status(204).send();
  });

  defineRoute(
    fastify,
    "POST /api/assets/assets/:id/balance",
    pre,
    async ({ req, reply, params, body }) => {
      const balance = await assetsService.recordAssetBalance(
        req.householdId!,
        params.id,
        body,
        actorCtx(req)
      );
      return reply.status(201).send(balance);
    }
  );

  defineRoute(fastify, "GET /api/assets/assets/:id/balances", pre, async ({ req, params }) =>
    assetsService.listAssetBalances(req.householdId!, params.id)
  );

  defineRoute(
    fastify,
    "PATCH /api/assets/assets/:id/balances/:balanceId",
    pre,
    async ({ req, params, body }) =>
      assetsService.updateAssetBalance(
        req.householdId!,
        params.id,
        params.balanceId,
        body,
        actorCtx(req)
      )
  );

  defineRoute(
    fastify,
    "DELETE /api/assets/assets/:id/balances/:balanceId",
    pre,
    async ({ req, reply, params }) => {
      await assetsService.deleteAssetBalance(
        req.householdId!,
        params.id,
        params.balanceId,
        actorCtx(req)
      );
      return reply.status(204).send();
    }
  );

  defineRoute(fastify, "POST /api/assets/assets/:id/confirm", pre, async ({ req, params }) =>
    assetsService.confirmAsset(req.householdId!, params.id, actorCtx(req))
  );

  // ── Accounts ──────────────────────────────────────────────────────────────

  defineRoute(fastify, "GET /api/assets/accounts/isa-allowance", pre, async ({ req }) =>
    assetsService.getIsaAllowanceSummary(req.householdId!)
  );

  defineRoute(fastify, "GET /api/assets/accounts/:type", pre, async ({ req, params, query }) =>
    assetsService.listAccountsByType(req.householdId!, params.type, {
      includeDisposed: query.disposed,
    })
  );

  defineRoute(fastify, "POST /api/assets/accounts", pre, async ({ req, reply, body }) => {
    const account = await assetsService.createAccount(req.householdId!, body, actorCtx(req));
    return reply.status(201).send(account);
  });

  defineRoute(fastify, "PATCH /api/assets/accounts/:id", pre, async ({ req, params, body }) =>
    assetsService.updateAccount(req.householdId!, params.id, body, actorCtx(req))
  );

  defineRoute(fastify, "DELETE /api/assets/accounts/:id", pre, async ({ req, reply, params }) => {
    await assetsService.deleteAccount(req.householdId!, params.id, actorCtx(req));
    return reply.status(204).send();
  });

  defineRoute(
    fastify,
    "POST /api/assets/accounts/:id/balance",
    pre,
    async ({ req, reply, params, body }) => {
      const balance = await assetsService.recordAccountBalance(
        req.householdId!,
        params.id,
        body,
        actorCtx(req)
      );
      return reply.status(201).send(balance);
    }
  );

  defineRoute(fastify, "GET /api/assets/accounts/:id/balances", pre, async ({ req, params }) =>
    assetsService.listAccountBalances(req.householdId!, params.id)
  );

  defineRoute(
    fastify,
    "PATCH /api/assets/accounts/:id/balances/:balanceId",
    pre,
    async ({ req, params, body }) =>
      assetsService.updateAccountBalance(
        req.householdId!,
        params.id,
        params.balanceId,
        body,
        actorCtx(req)
      )
  );

  defineRoute(
    fastify,
    "DELETE /api/assets/accounts/:id/balances/:balanceId",
    pre,
    async ({ req, reply, params }) => {
      await assetsService.deleteAccountBalance(
        req.householdId!,
        params.id,
        params.balanceId,
        actorCtx(req)
      );
      return reply.status(204).send();
    }
  );

  defineRoute(fastify, "POST /api/assets/accounts/:id/close", pre, async ({ req, params, body }) =>
    assetsService.closeAccount(req.householdId!, params.id, body, actorCtx(req))
  );

  defineRoute(fastify, "POST /api/assets/accounts/:id/confirm", pre, async ({ req, params }) =>
    assetsService.confirmAccount(req.householdId!, params.id, actorCtx(req))
  );
}
