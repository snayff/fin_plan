import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { waterfallService } from "../services/waterfall.service.js";
import { actorCtx } from "../lib/actor-ctx.js";
import { snapshotService } from "../services/snapshot.service.js";
import { subcategoryService } from "../services/subcategory.service.js";
import {
  createIncomeSourceSchema,
  updateIncomeSourceSchema,
  createCommittedItemSchema,
  updateCommittedItemSchema,
  createDiscretionaryItemSchema,
  updateDiscretionaryItemSchema,
  confirmBatchSchema,
  deleteAllWaterfallSchema,
  WaterfallTierEnum,
  createPeriodSchema,
  updatePeriodSchema,
  batchSaveSubcategoriesSchema,
  resetSubcategoriesSchema,
  createSubcategorySchema,
  idParamSchema,
  idSchema,
  type PeriodItemType,
} from "@finplan/shared";
import { periodService } from "../services/period.service.js";
import { prisma } from "../config/database.js";
import { NotFoundError } from "../utils/errors.js";
import { assertOwnerOrAdmin } from "../services/authorisation.js";

// Route-param schemas — bound the free-text id segments so a malformed id
// surfaces as a consistent 400 instead of reaching Prisma raw (#SEC-6). The
// `type` / `itemType` / `tier` segments are validated separately downstream
// (typed switch / WaterfallTierEnum.parse).
const historyParamsSchema = z.object({ type: z.string().min(1), id: idSchema });
const periodItemParamsSchema = z.object({
  itemType: z.string().min(1),
  itemId: idSchema,
});

export async function waterfallRoutes(fastify: FastifyInstance) {
  const pre = {
    preHandler: [
      authMiddleware,
      async (request: FastifyRequest) => {
        // A failure here fails the request through the error handler: the
        // baseline must exist before the first change it records.
        if (["POST", "PATCH", "DELETE"].includes(request.method) && request.householdId) {
          await snapshotService.ensureBaselineSnapshot(request.householdId);
        }
      },
    ],
  };

  const preMutation = {
    ...pre,
    config: { rateLimit: { max: 30, timeWindow: "15 minutes" } },
  };

  fastify.addHook("onResponse", async (request, reply) => {
    if (
      ["POST", "PATCH", "DELETE"].includes(request.method) &&
      reply.statusCode < 300 &&
      request.householdId
    ) {
      snapshotService.refreshTodayAutoSnapshotInBackground(request.householdId, request.log);
    }
  });

  // ─── Summary ──────────────────────────────────────────────────────────────

  fastify.get("/", pre, async (req, reply) => {
    const householdId = req.householdId!;
    // Auto Jan 1 snapshot — written once, on the first load of the new year.
    // Awaited so a failure reaches the error handler rather than vanishing.
    await snapshotService.ensureJan1Snapshot(householdId);
    const summary = await waterfallService.getWaterfallSummary(householdId);
    return reply.send(summary);
  });

  fastify.get("/financial-summary", pre, async (req, reply) => {
    const summary = await snapshotService.getFinancialSummary(req.householdId!);
    return reply.send(summary);
  });

  // ─── Income ───────────────────────────────────────────────────────────────

  fastify.get("/income", pre, async (req, reply) => {
    const sources = await waterfallService.listIncome(req.householdId!);
    return reply.send(sources);
  });

  fastify.post("/income", preMutation, async (req, reply) => {
    const data = createIncomeSourceSchema.parse(req.body);
    // The item and its opening period are created atomically (#130).
    const source = await waterfallService.createIncome(req.householdId!, data, actorCtx(req), {
      startDate: data.startDate ?? new Date(),
      endDate: data.endDate,
      amount: data.amount,
    });
    return reply.status(201).send(source);
  });

  fastify.patch("/income/:id", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const data = updateIncomeSourceSchema.parse(req.body);
    const source = await waterfallService.updateIncome(req.householdId!, id, data, actorCtx(req));
    return reply.send(source);
  });

  fastify.delete("/income/:id", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    await waterfallService.deleteIncome(req.householdId!, id, actorCtx(req));
    return reply.status(204).send();
  });

  fastify.post("/income/:id/confirm", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const source = await waterfallService.confirmIncome(req.householdId!, id, actorCtx(req));
    return reply.send(source);
  });

  // ─── Committed bills ──────────────────────────────────────────────────────

  fastify.get("/committed", pre, async (req, reply) => {
    const bills = await waterfallService.listCommitted(req.householdId!);
    return reply.send(bills);
  });

  fastify.post("/committed", preMutation, async (req, reply) => {
    const data = createCommittedItemSchema.parse(req.body);
    const bill = await waterfallService.createCommitted(req.householdId!, data, actorCtx(req), {
      startDate: data.startDate ?? new Date(),
      endDate: data.endDate,
      amount: data.amount,
    });
    return reply.status(201).send(bill);
  });

  fastify.patch("/committed/:id", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const data = updateCommittedItemSchema.parse(req.body);
    const bill = await waterfallService.updateCommitted(req.householdId!, id, data, actorCtx(req));
    return reply.send(bill);
  });

  fastify.delete("/committed/:id", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    await waterfallService.deleteCommitted(req.householdId!, id, actorCtx(req));
    return reply.status(204).send();
  });

  fastify.post("/committed/:id/confirm", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const bill = await waterfallService.confirmCommitted(req.householdId!, id, actorCtx(req));
    return reply.send(bill);
  });

  // ─── Yearly bills ─────────────────────────────────────────────────────────

  fastify.get("/yearly", pre, async (req, reply) => {
    const bills = await waterfallService.listYearly(req.householdId!);
    return reply.send(bills);
  });

  fastify.post("/yearly", preMutation, async (req, reply) => {
    const data = createCommittedItemSchema.parse(req.body);
    const bill = await waterfallService.createYearly(req.householdId!, data, actorCtx(req), {
      startDate: data.startDate ?? new Date(),
      endDate: data.endDate,
      amount: data.amount,
    });
    return reply.status(201).send(bill);
  });

  fastify.patch("/yearly/:id", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const data = updateCommittedItemSchema.parse(req.body);
    const bill = await waterfallService.updateYearly(req.householdId!, id, data, actorCtx(req));
    return reply.send(bill);
  });

  fastify.delete("/yearly/:id", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    await waterfallService.deleteYearly(req.householdId!, id, actorCtx(req));
    return reply.status(204).send();
  });

  fastify.post("/yearly/:id/confirm", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const bill = await waterfallService.confirmYearly(req.householdId!, id, actorCtx(req));
    return reply.send(bill);
  });

  // ─── Discretionary ────────────────────────────────────────────────────────

  fastify.get("/discretionary", pre, async (req, reply) => {
    const cats = await waterfallService.listDiscretionary(req.householdId!);
    return reply.send(cats);
  });

  fastify.post("/discretionary", preMutation, async (req, reply) => {
    const data = createDiscretionaryItemSchema.parse(req.body);
    const cat = await waterfallService.createDiscretionary(req.householdId!, data, actorCtx(req), {
      startDate: data.startDate ?? new Date(),
      endDate: data.endDate,
      amount: data.amount,
    });
    return reply.status(201).send(cat);
  });

  fastify.patch("/discretionary/:id", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const data = updateDiscretionaryItemSchema.parse(req.body);
    const cat = await waterfallService.updateDiscretionary(
      req.householdId!,
      id,
      data,
      actorCtx(req)
    );
    return reply.send(cat);
  });

  fastify.delete("/discretionary/:id", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    await waterfallService.deleteDiscretionary(req.householdId!, id, actorCtx(req));
    return reply.status(204).send();
  });

  fastify.post("/discretionary/:id/confirm", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const cat = await waterfallService.confirmDiscretionary(req.householdId!, id, actorCtx(req));
    return reply.send(cat);
  });

  // ─── Savings allocations ──────────────────────────────────────────────────

  fastify.get("/savings", pre, async (req, reply) => {
    const allocs = await waterfallService.listSavings(req.householdId!);
    return reply.send(allocs);
  });

  fastify.post("/savings", preMutation, async (req, reply) => {
    const data = createDiscretionaryItemSchema.parse(req.body);
    const alloc = await waterfallService.createSavings(req.householdId!, data, actorCtx(req), {
      startDate: data.startDate ?? new Date(),
      endDate: data.endDate,
      amount: data.amount,
    });
    return reply.status(201).send(alloc);
  });

  fastify.patch("/savings/:id", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const data = updateDiscretionaryItemSchema.parse(req.body);
    const alloc = await waterfallService.updateSavings(req.householdId!, id, data, actorCtx(req));
    return reply.send(alloc);
  });

  fastify.delete("/savings/:id", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    await waterfallService.deleteSavings(req.householdId!, id, actorCtx(req));
    return reply.status(204).send();
  });

  fastify.post("/savings/:id/confirm", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const alloc = await waterfallService.confirmSavings(req.householdId!, id, actorCtx(req));
    return reply.send(alloc);
  });

  // ─── History ──────────────────────────────────────────────────────────────

  fastify.get("/history/:type/:id", pre, async (req, reply) => {
    const { type, id } = historyParamsSchema.parse(req.params);
    const history = await waterfallService.getHistory(req.householdId!, type, id);
    return reply.send(history);
  });

  // ─── Batch + rebuild ──────────────────────────────────────────────────────

  fastify.post("/confirm-batch", preMutation, async (req, reply) => {
    const data = confirmBatchSchema.parse(req.body);
    await waterfallService.confirmBatch(req.householdId!, data, actorCtx(req));
    return reply.status(204).send();
  });

  fastify.delete("/all", preMutation, async (req, reply) => {
    deleteAllWaterfallSchema.parse(req.body);
    // Destructive whole-household wipe — restrict to owner/admin. This route is
    // active-household-scoped (req.householdId), so the role the auth middleware
    // attached is the caller's role for this household — use it directly.
    assertOwnerOrAdmin(req.user!.role);
    await waterfallService.deleteAll(req.householdId!, actorCtx(req));
    return reply.status(204).send();
  });

  // ─── Periods ──────────────────────────────────────────────────────────────

  fastify.get("/periods/:itemType/:itemId", pre, async (req, reply) => {
    const { itemType, itemId } = periodItemParamsSchema.parse(req.params);
    const narrowedType = await verifyItemOwnership(req.householdId!, itemType, itemId);
    const periods = await periodService.listPeriods(req.householdId!, narrowedType, itemId);
    return reply.send(periods);
  });

  fastify.post("/periods", preMutation, async (req, reply) => {
    const data = createPeriodSchema.parse(req.body);
    await verifyItemOwnership(req.householdId!, data.itemType, data.itemId);
    const period = await periodService.createPeriod(req.householdId!, data, actorCtx(req));
    return reply.status(201).send(period);
  });

  fastify.patch("/periods/:id", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const data = updatePeriodSchema.parse(req.body);
    // Verify ownership via parent item
    const existing = await prisma.itemAmountPeriod.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError("Period not found");
    await verifyItemOwnership(req.householdId!, existing.itemType, existing.itemId);
    const period = await periodService.updatePeriod(req.householdId!, id, data, actorCtx(req));
    return reply.send(period);
  });

  fastify.delete("/periods/:id", preMutation, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    // Verify ownership via parent item
    const existing = await prisma.itemAmountPeriod.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError("Period not found");
    await verifyItemOwnership(req.householdId!, existing.itemType, existing.itemId);
    const result = await periodService.deletePeriod(req.householdId!, id, actorCtx(req));
    if (result?.deleteItem) {
      switch (result.itemType) {
        case "income_source":
          await waterfallService.deleteIncome(req.householdId!, result.itemId!, actorCtx(req));
          break;
        case "committed_item":
          await waterfallService.deleteCommitted(req.householdId!, result.itemId!, actorCtx(req));
          break;
        case "discretionary_item":
          await waterfallService.deleteDiscretionary(
            req.householdId!,
            result.itemId!,
            actorCtx(req)
          );
          break;
      }
      return reply.status(200).send({ deleted: "item", itemId: result.itemId });
    }
    return reply.status(204).send();
  });

  // ─── Subcategories ─────────────────────────────────────────────────────────

  fastify.get("/subcategories/:tier", pre, async (req, reply) => {
    const { tier } = req.params as { tier: string };
    const parsedTier = WaterfallTierEnum.parse(tier);
    const householdId = req.householdId!;
    await subcategoryService.ensureSubcategories(householdId);
    const subcategories = await subcategoryService.listByTier(householdId, parsedTier);
    return reply.send(subcategories);
  });

  // ─── Subcategory mutations ──────────────────────────────────────────────────

  fastify.get("/subcategories/:tier/counts", pre, async (req, reply) => {
    const { tier } = req.params as { tier: string };
    const parsedTier = WaterfallTierEnum.parse(tier);
    const counts = await subcategoryService.getItemCounts(req.householdId!, parsedTier);
    return reply.send(counts);
  });

  fastify.put("/subcategories/:tier", preMutation, async (req, reply) => {
    const { tier } = req.params as { tier: string };
    const parsedTier = WaterfallTierEnum.parse(tier);
    const body = batchSaveSubcategoriesSchema.parse(req.body);
    await subcategoryService.batchSave(req.householdId!, parsedTier, body, actorCtx(req));
    const updated = await subcategoryService.listByTier(req.householdId!, parsedTier);
    return reply.send(updated);
  });

  fastify.post("/subcategories/:tier", preMutation, async (req, reply) => {
    const { tier } = req.params as { tier: string };
    const parsedTier = WaterfallTierEnum.parse(tier);
    const body = createSubcategorySchema.parse(req.body);
    const sub = await subcategoryService.create(
      req.householdId!,
      parsedTier,
      body.name,
      actorCtx(req)
    );
    return reply.status(201).send(sub);
  });

  fastify.post("/subcategories/reset", preMutation, async (req, reply) => {
    const body = resetSubcategoriesSchema.parse(req.body);
    await subcategoryService.resetToDefaults(req.householdId!, body, actorCtx(req));
    return reply.send({ success: true });
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function assertOwned(item: { householdId: string } | null, householdId: string, label: string) {
  if (!item) throw new NotFoundError(`${label} not found`);
  if (item.householdId !== householdId) throw new NotFoundError(`${label} not found`);
}

async function verifyItemOwnership(
  householdId: string,
  itemType: string,
  itemId: string
): Promise<PeriodItemType> {
  switch (itemType) {
    case "income_source": {
      const item = await prisma.incomeSource.findUnique({
        where: { id: itemId },
      });
      assertOwned(item, householdId, "Income source");
      return "income_source";
    }
    case "committed_item": {
      const item = await prisma.committedItem.findUnique({
        where: { id: itemId },
      });
      assertOwned(item, householdId, "Committed item");
      return "committed_item";
    }
    case "discretionary_item": {
      const item = await prisma.discretionaryItem.findUnique({
        where: { id: itemId },
      });
      assertOwned(item, householdId, "Discretionary item");
      return "discretionary_item";
    }
    default:
      throw new NotFoundError("Unknown item type");
  }
}
