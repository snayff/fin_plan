import type { FastifyInstance, FastifyRequest, RouteShorthandOptions } from "fastify";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { waterfallService } from "../services/waterfall.service.js";
import { actorCtx } from "../lib/actor-ctx.js";
import { defineRoute } from "../lib/define-route.js";
import type { ActorCtx } from "../services/audit.service.js";
import { snapshotService } from "../services/snapshot.service.js";
import { subcategoryService } from "../services/subcategory.service.js";
import { assertOwnerOrAdmin } from "../services/authorisation.js";
import type { ApiParsed } from "@finplan/shared";

const MUTATING_METHODS = ["POST", "PATCH", "DELETE"];

type ItemKind = "income" | "committed" | "discretionary";

/**
 * The five item routes (list, create, update, delete, confirm) for one waterfall
 * item kind. The create and update bodies are parsed with the kind's contract
 * schemas.
 *
 * Create, update and confirm answer with the item as the list returns it (its
 * current amount, lifecycle state and periods), so each item kind has one
 * wire shape.
 */
interface ItemRouteConfig<K extends ItemKind> {
  kind: K;
  list: (householdId: string) => Promise<unknown>;
  get: (householdId: string, id: string) => Promise<unknown>;
  create: (
    householdId: string,
    data: ApiParsed<`POST /api/waterfall/${K}`, "body">,
    ctx: ActorCtx
  ) => Promise<{ id: string }>;
  update: (
    householdId: string,
    id: string,
    data: ApiParsed<`PATCH /api/waterfall/${K}/:id`, "body">,
    ctx: ActorCtx
  ) => Promise<unknown>;
  remove: (householdId: string, id: string, ctx: ActorCtx) => Promise<unknown>;
  confirm: (householdId: string, id: string, ctx: ActorCtx) => Promise<unknown>;
}

function registerItemRoutes<K extends ItemKind>(
  fastify: FastifyInstance,
  opts: { read: RouteShorthandOptions; mutate: RouteShorthandOptions },
  cfg: ItemRouteConfig<K>
) {
  const path = `/api/waterfall/${cfg.kind}` as const;
  // Every `:id` route parses `idParamSchema`; TS cannot resolve that through the
  // generic kind, hence the narrow cast.
  const itemId = (params: unknown) => (params as { id: string }).id;

  defineRoute(fastify, `GET ${path}`, opts.read, async ({ req }) => cfg.list(req.householdId!));

  defineRoute(fastify, `POST ${path}`, opts.mutate, async ({ req, reply, body }) => {
    const created = await cfg.create(req.householdId!, body, actorCtx(req));
    return reply.status(201).send(await cfg.get(req.householdId!, created.id));
  });

  defineRoute(fastify, `PATCH ${path}/:id`, opts.mutate, async ({ req, params, body }) => {
    const id = itemId(params);
    await cfg.update(req.householdId!, id, body, actorCtx(req));
    return cfg.get(req.householdId!, id);
  });

  defineRoute(fastify, `DELETE ${path}/:id`, opts.mutate, async ({ req, reply, params }) => {
    const id = itemId(params);
    await cfg.remove(req.householdId!, id, actorCtx(req));
    return reply.status(204).send();
  });

  defineRoute(fastify, `POST ${path}/:id/confirm`, opts.mutate, async ({ req, params }) => {
    const id = itemId(params);
    await cfg.confirm(req.householdId!, id, actorCtx(req));
    return cfg.get(req.householdId!, id);
  });
}

export async function waterfallRoutes(fastify: FastifyInstance) {
  // Snapshot side effects are hooks, not handler logic: a mutation first needs
  // the baseline snapshot (a failure fails the request). Daily history is
  // written by the financial summary (at most once a day), not by mutations.
  const ensureBaseline = async (request: FastifyRequest) => {
    if (MUTATING_METHODS.includes(request.method) && request.householdId) {
      await snapshotService.ensureBaselineSnapshot(request.householdId);
    }
  };

  const pre = { preHandler: [authMiddleware, ensureBaseline] };
  const preMutation = {
    ...pre,
    config: { rateLimit: { max: 30, timeWindow: "15 minutes" } },
  };
  // The first summary load of a new year writes the 1 January snapshot. It is
  // awaited so a failure reaches the error handler rather than vanishing.
  const preSummary = {
    preHandler: [
      ...pre.preHandler,
      async (request: FastifyRequest) => {
        await snapshotService.ensureJan1Snapshot(request.householdId!);
      },
    ],
  };

  const itemOpts = { read: pre, mutate: preMutation };

  // ─── Summary ──────────────────────────────────────────────────────────────

  defineRoute(fastify, "GET /api/waterfall", preSummary, async ({ req }) =>
    waterfallService.getWaterfallSummary(req.householdId!)
  );

  defineRoute(fastify, "GET /api/waterfall/financial-summary", pre, async ({ req }) =>
    snapshotService.getFinancialSummary(req.householdId!)
  );

  // ─── Items ────────────────────────────────────────────────────────────────

  registerItemRoutes(fastify, itemOpts, {
    kind: "income",
    list: waterfallService.listIncome,
    get: waterfallService.getIncome,
    create: waterfallService.createIncome,
    update: waterfallService.updateIncome,
    remove: waterfallService.deleteIncome,
    confirm: waterfallService.confirmIncome,
  });

  registerItemRoutes(fastify, itemOpts, {
    kind: "committed",
    list: waterfallService.listCommitted,
    get: waterfallService.getCommitted,
    create: waterfallService.createCommitted,
    update: waterfallService.updateCommitted,
    remove: waterfallService.deleteCommitted,
    confirm: waterfallService.confirmCommitted,
  });

  registerItemRoutes(fastify, itemOpts, {
    kind: "discretionary",
    list: waterfallService.listDiscretionary,
    get: waterfallService.getDiscretionary,
    create: waterfallService.createDiscretionary,
    update: waterfallService.updateDiscretionary,
    remove: waterfallService.deleteDiscretionary,
    confirm: waterfallService.confirmDiscretionary,
  });

  // ─── Rebuild ──────────────────────────────────────────────────────

  defineRoute(fastify, "DELETE /api/waterfall/all", preMutation, async ({ req, reply }) => {
    // Destructive whole-household wipe — owner/admin only. This route is
    // active-household-scoped, so the role the auth middleware attached is the
    // caller's role for this household.
    assertOwnerOrAdmin(req.user!.role);
    await waterfallService.deleteAll(req.householdId!, actorCtx(req));
    return reply.status(204).send();
  });

  // ─── Periods ──────────────────────────────────────────────────────────────

  defineRoute(
    fastify,
    "GET /api/waterfall/periods/:itemType/:itemId",
    pre,
    async ({ req, params }) =>
      waterfallService.listItemPeriods(req.householdId!, params.itemType, params.itemId)
  );

  defineRoute(fastify, "POST /api/waterfall/periods", preMutation, async ({ req, reply, body }) => {
    const period = await waterfallService.createItemPeriod(req.householdId!, body, actorCtx(req));
    return reply.status(201).send(period);
  });

  defineRoute(
    fastify,
    "PATCH /api/waterfall/periods/:id",
    preMutation,
    async ({ req, params, body }) =>
      waterfallService.updateItemPeriod(req.householdId!, params.id, body, actorCtx(req))
  );

  // Deleting an item's last period deletes the item too; either way 204.
  defineRoute(
    fastify,
    "DELETE /api/waterfall/periods/:id",
    preMutation,
    async ({ req, reply, params }) => {
      await waterfallService.deleteItemPeriod(req.householdId!, params.id, actorCtx(req));
      return reply.status(204).send();
    }
  );

  // ─── Subcategories ────────────────────────────────────────────────────────

  defineRoute(fastify, "GET /api/waterfall/subcategories/:tier", pre, async ({ req, params }) =>
    subcategoryService.listForTier(req.householdId!, params.tier)
  );

  defineRoute(
    fastify,
    "GET /api/waterfall/subcategories/:tier/counts",
    pre,
    async ({ req, params }) => subcategoryService.getItemCounts(req.householdId!, params.tier)
  );

  defineRoute(
    fastify,
    "PUT /api/waterfall/subcategories/:tier",
    preMutation,
    async ({ req, params, body }) =>
      subcategoryService.batchSave(req.householdId!, params.tier, body, actorCtx(req))
  );

  defineRoute(
    fastify,
    "POST /api/waterfall/subcategories/:tier",
    preMutation,
    async ({ req, reply, params, body }) => {
      const sub = await subcategoryService.create(
        req.householdId!,
        params.tier,
        body.name,
        actorCtx(req)
      );
      return reply.status(201).send(sub);
    }
  );

  defineRoute(
    fastify,
    "POST /api/waterfall/subcategories/reset",
    preMutation,
    async ({ req, reply, body }) => {
      await subcategoryService.resetToDefaults(req.householdId!, body, actorCtx(req));
      return reply.status(204).send();
    }
  );
}
