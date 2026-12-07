import type { FastifyInstance, FastifyRequest, RouteShorthandOptions } from "fastify";
import type { z } from "zod";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { waterfallService } from "../services/waterfall.service.js";
import { actorCtx } from "../lib/actor-ctx.js";
import type { ActorCtx } from "../services/audit.service.js";
import { snapshotService } from "../services/snapshot.service.js";
import { subcategoryService } from "../services/subcategory.service.js";
import { assertOwnerOrAdmin } from "../services/authorisation.js";
import {
  createIncomeSourceSchema,
  updateIncomeSourceSchema,
  createCommittedItemSchema,
  updateCommittedItemSchema,
  createDiscretionaryItemSchema,
  updateDiscretionaryItemSchema,
  confirmBatchSchema,
  deleteAllWaterfallSchema,
  createPeriodSchema,
  updatePeriodSchema,
  batchSaveSubcategoriesSchema,
  resetSubcategoriesSchema,
  createSubcategorySchema,
  idParamSchema,
  waterfallHistoryParamsSchema,
  periodItemParamsSchema,
  waterfallTierParamSchema,
} from "@finplan/shared";

const MUTATING_METHODS = ["POST", "PATCH", "DELETE"];

/**
 * The five item routes (list, create, update, delete, confirm) for one waterfall
 * item kind. Yearly bills and savings allocations reuse the committed and
 * discretionary schemas and service operations; only the path and list differ.
 *
 * Create, update and confirm answer with the item as the list returns it (its
 * current amount, lifecycle state and periods), so each item kind has one
 * wire shape.
 */
interface ItemRouteConfig<C, U> {
  path: string;
  createSchema: z.ZodType<C, z.ZodTypeDef, unknown>;
  updateSchema: z.ZodType<U, z.ZodTypeDef, unknown>;
  list: (householdId: string) => Promise<unknown>;
  get: (householdId: string, id: string) => Promise<unknown>;
  create: (householdId: string, data: C, ctx: ActorCtx) => Promise<{ id: string }>;
  update: (householdId: string, id: string, data: U, ctx: ActorCtx) => Promise<unknown>;
  remove: (householdId: string, id: string, ctx: ActorCtx) => Promise<unknown>;
  confirm: (householdId: string, id: string, ctx: ActorCtx) => Promise<unknown>;
}

function registerItemRoutes<C, U>(
  fastify: FastifyInstance,
  opts: { read: RouteShorthandOptions; mutate: RouteShorthandOptions },
  cfg: ItemRouteConfig<C, U>
) {
  const { path } = cfg;

  fastify.get(path, opts.read, async (req, reply) => {
    return reply.send(await cfg.list(req.householdId!));
  });

  fastify.post(path, opts.mutate, async (req, reply) => {
    const data = cfg.createSchema.parse(req.body);
    const created = await cfg.create(req.householdId!, data, actorCtx(req));
    return reply.status(201).send(await cfg.get(req.householdId!, created.id));
  });

  fastify.patch(`${path}/:id`, opts.mutate, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const data = cfg.updateSchema.parse(req.body);
    await cfg.update(req.householdId!, id, data, actorCtx(req));
    return reply.send(await cfg.get(req.householdId!, id));
  });

  fastify.delete(`${path}/:id`, opts.mutate, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    await cfg.remove(req.householdId!, id, actorCtx(req));
    return reply.status(204).send();
  });

  fastify.post(`${path}/:id/confirm`, opts.mutate, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    await cfg.confirm(req.householdId!, id, actorCtx(req));
    return reply.send(await cfg.get(req.householdId!, id));
  });
}

export async function waterfallRoutes(fastify: FastifyInstance) {
  // Snapshot side effects are hooks, not handler logic: a mutation first needs
  // the baseline snapshot (a failure fails the request), and a successful one
  // refreshes today's auto-snapshot in the background.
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

  fastify.addHook("onResponse", async (request, reply) => {
    if (
      MUTATING_METHODS.includes(request.method) &&
      reply.statusCode < 300 &&
      request.householdId
    ) {
      snapshotService.refreshTodayAutoSnapshotInBackground(request.householdId, request.log);
    }
  });

  const itemOpts = { read: pre, mutate: preMutation };

  // ─── Summary ──────────────────────────────────────────────────────────────

  fastify.get("/", preSummary, async (req, reply) => {
    return reply.send(await waterfallService.getWaterfallSummary(req.householdId!));
  });

  fastify.get("/financial-summary", pre, async (req, reply) => {
    return reply.send(await snapshotService.getFinancialSummary(req.householdId!));
  });

  // ─── Items ────────────────────────────────────────────────────────────────

  registerItemRoutes(fastify, itemOpts, {
    path: "/income",
    createSchema: createIncomeSourceSchema,
    updateSchema: updateIncomeSourceSchema,
    list: waterfallService.listIncome,
    get: waterfallService.getIncome,
    create: waterfallService.createIncome,
    update: waterfallService.updateIncome,
    remove: waterfallService.deleteIncome,
    confirm: waterfallService.confirmIncome,
  });

  registerItemRoutes(fastify, itemOpts, {
    path: "/committed",
    createSchema: createCommittedItemSchema,
    updateSchema: updateCommittedItemSchema,
    list: waterfallService.listCommitted,
    get: waterfallService.getCommitted,
    create: waterfallService.createCommitted,
    update: waterfallService.updateCommitted,
    remove: waterfallService.deleteCommitted,
    confirm: waterfallService.confirmCommitted,
  });

  registerItemRoutes(fastify, itemOpts, {
    path: "/yearly",
    createSchema: createCommittedItemSchema,
    updateSchema: updateCommittedItemSchema,
    list: waterfallService.listYearly,
    get: waterfallService.getCommitted,
    create: waterfallService.createYearly,
    update: waterfallService.updateYearly,
    remove: waterfallService.deleteYearly,
    confirm: waterfallService.confirmYearly,
  });

  registerItemRoutes(fastify, itemOpts, {
    path: "/discretionary",
    createSchema: createDiscretionaryItemSchema,
    updateSchema: updateDiscretionaryItemSchema,
    list: waterfallService.listDiscretionary,
    get: waterfallService.getDiscretionary,
    create: waterfallService.createDiscretionary,
    update: waterfallService.updateDiscretionary,
    remove: waterfallService.deleteDiscretionary,
    confirm: waterfallService.confirmDiscretionary,
  });

  registerItemRoutes(fastify, itemOpts, {
    path: "/savings",
    createSchema: createDiscretionaryItemSchema,
    updateSchema: updateDiscretionaryItemSchema,
    list: waterfallService.listSavings,
    get: waterfallService.getDiscretionary,
    create: waterfallService.createSavings,
    update: waterfallService.updateSavings,
    remove: waterfallService.deleteSavings,
    confirm: waterfallService.confirmSavings,
  });

  // ─── History ──────────────────────────────────────────────────────────────

  fastify.get("/history/:type/:id", pre, async (req, reply) => {
    const { type, id } = waterfallHistoryParamsSchema.parse(req.params);
    return reply.send(await waterfallService.getHistory(req.householdId!, type, id));
  });

  // ─── Batch + rebuild ──────────────────────────────────────────────────────

  fastify.post("/confirm-batch", preMutation, async (req, reply) => {
    const data = confirmBatchSchema.parse(req.body);
    await waterfallService.confirmBatch(req.householdId!, data, actorCtx(req));
    return reply.status(204).send();
  });

  fastify.delete("/all", preMutation, async (req, reply) => {
    deleteAllWaterfallSchema.parse(req.body);
    // Destructive whole-household wipe — owner/admin only. This route is
    // active-household-scoped, so the role the auth middleware attached is the
    // caller's role for this household.
    assertOwnerOrAdmin(req.user!.role);
    await waterfallService.deleteAll(req.householdId!, actorCtx(req));
    return reply.status(204).send();
  });

  // ─── Periods ──────────────────────────────────────────────────────────────

  fastify.get("/periods/:itemType/:itemId", pre, async (req, reply) => {
    const { itemType, itemId } = periodItemParamsSchema.parse(req.params);
    return reply.send(await waterfallService.listItemPeriods(req.householdId!, itemType, itemId));
  });

  fastify.post("/periods", preMutation, async (req, reply) => {
    const data = createPeriodSchema.parse(req.body);
    const period = await waterfallService.createItemPeriod(req.householdId!, data, actorCtx(req));
    return reply.status(201).send(period);
  });

  fastify.patch("/periods/:id", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const data = updatePeriodSchema.parse(req.body);
    return reply.send(
      await waterfallService.updateItemPeriod(req.householdId!, id, data, actorCtx(req))
    );
  });

  // Deleting an item's last period deletes the item too; either way 204.
  fastify.delete("/periods/:id", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    await waterfallService.deleteItemPeriod(req.householdId!, id, actorCtx(req));
    return reply.status(204).send();
  });

  // ─── Subcategories ────────────────────────────────────────────────────────

  fastify.get("/subcategories/:tier", pre, async (req, reply) => {
    const { tier } = waterfallTierParamSchema.parse(req.params);
    return reply.send(await subcategoryService.listForTier(req.householdId!, tier));
  });

  fastify.get("/subcategories/:tier/counts", pre, async (req, reply) => {
    const { tier } = waterfallTierParamSchema.parse(req.params);
    return reply.send(await subcategoryService.getItemCounts(req.householdId!, tier));
  });

  fastify.put("/subcategories/:tier", preMutation, async (req, reply) => {
    const { tier } = waterfallTierParamSchema.parse(req.params);
    const body = batchSaveSubcategoriesSchema.parse(req.body);
    return reply.send(
      await subcategoryService.batchSave(req.householdId!, tier, body, actorCtx(req))
    );
  });

  fastify.post("/subcategories/:tier", preMutation, async (req, reply) => {
    const { tier } = waterfallTierParamSchema.parse(req.params);
    const { name } = createSubcategorySchema.parse(req.body);
    const sub = await subcategoryService.create(req.householdId!, tier, name, actorCtx(req));
    return reply.status(201).send(sub);
  });

  fastify.post("/subcategories/reset", preMutation, async (req, reply) => {
    const body = resetSubcategoriesSchema.parse(req.body);
    await subcategoryService.resetToDefaults(req.householdId!, body, actorCtx(req));
    return reply.status(204).send();
  });
}
