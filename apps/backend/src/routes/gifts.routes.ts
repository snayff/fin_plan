import type { FastifyInstance } from "fastify";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { giftsService } from "../services/gifts.service.js";
import { actorCtx } from "../lib/actor-ctx.js";
import {
  createGiftPersonSchema,
  updateGiftPersonSchema,
  createGiftEventSchema,
  updateGiftEventSchema,
  upsertGiftAllocationSchema,
  bulkUpsertAllocationsSchema,
  setGiftBudgetSchema,
  setGiftPlannerModeSchema,
  giftAllocationParamsSchema,
  giftConfigPeopleQuerySchema,
  idParamSchema,
  yearParamSchema,
  yearQuerySchema,
} from "@finplan/shared";

export async function giftsRoutes(fastify: FastifyInstance) {
  const pre = { preHandler: [authMiddleware] };

  // ─── Reads ──────────────────────────────────────────────────────────────────

  fastify.get("/settings", pre, async (req, reply) => {
    return reply.send(await giftsService.getPlannerSettings(req.householdId!));
  });

  fastify.get("/state", pre, async (req, reply) => {
    const { year } = yearQuerySchema.parse(req.query);
    const state = await giftsService.openPlannerState(req.householdId!, year, req.user!.userId);
    return reply.send(state);
  });

  fastify.get("/people/:id", pre, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const { year } = yearQuerySchema.parse(req.query);
    return reply.send(await giftsService.getPersonDetail(req.householdId!, id, year));
  });

  fastify.get("/upcoming", pre, async (req, reply) => {
    const { year } = yearQuerySchema.parse(req.query);
    return reply.send(await giftsService.getUpcoming(req.householdId!, year));
  });

  fastify.get("/years", pre, async (req, reply) => {
    return reply.send(await giftsService.listYearsWithData(req.householdId!));
  });

  fastify.get("/config/people", pre, async (req, reply) => {
    const { filter, year } = giftConfigPeopleQuerySchema.parse(req.query);
    const list = await giftsService.listPeopleForConfig(req.householdId!, filter ?? "all", year);
    return reply.send(list);
  });

  fastify.get("/config/events", pre, async (req, reply) => {
    return reply.send(await giftsService.listEventsForConfig(req.householdId!));
  });

  fastify.get("/config/quick-add-matrix", pre, async (req, reply) => {
    const { year } = yearQuerySchema.parse(req.query);
    return reply.send(await giftsService.getQuickAddMatrix(req.householdId!, year));
  });

  // ─── People mutations ───────────────────────────────────────────────────────

  fastify.post("/people", pre, async (req, reply) => {
    const data = createGiftPersonSchema.parse(req.body);
    const person = await giftsService.createPerson(req.householdId!, data, actorCtx(req));
    return reply.status(201).send(person);
  });

  fastify.patch("/people/:id", pre, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const data = updateGiftPersonSchema.parse(req.body);
    const person = await giftsService.updatePerson(req.householdId!, id, data, actorCtx(req));
    return reply.send(person);
  });

  fastify.delete("/people/:id", pre, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    await giftsService.deletePerson(req.householdId!, id, actorCtx(req));
    return reply.status(204).send();
  });

  // ─── Event mutations ────────────────────────────────────────────────────────

  fastify.post("/events", pre, async (req, reply) => {
    const data = createGiftEventSchema.parse(req.body);
    const event = await giftsService.createEvent(req.householdId!, data, actorCtx(req));
    return reply.status(201).send(event);
  });

  fastify.patch("/events/:id", pre, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    const data = updateGiftEventSchema.parse(req.body);
    const event = await giftsService.updateEvent(req.householdId!, id, data, actorCtx(req));
    return reply.send(event);
  });

  fastify.delete("/events/:id", pre, async (req, reply) => {
    const { id } = idParamSchema.parse(req.params);
    await giftsService.deleteEvent(req.householdId!, id, actorCtx(req));
    return reply.status(204).send();
  });

  // ─── Allocation mutations ───────────────────────────────────────────────────

  fastify.put("/allocations/:personId/:eventId/:year", pre, async (req, reply) => {
    const { personId, eventId, year } = giftAllocationParamsSchema.parse(req.params);
    const data = upsertGiftAllocationSchema.parse(req.body);
    const result = await giftsService.upsertAllocation(
      req.householdId!,
      personId,
      eventId,
      year,
      data,
      actorCtx(req)
    );
    return reply.send(result);
  });

  fastify.post("/allocations/bulk", pre, async (req, reply) => {
    const data = bulkUpsertAllocationsSchema.parse(req.body);
    const result = await giftsService.bulkUpsertAllocations(req.householdId!, data, actorCtx(req));
    return reply.send(result);
  });

  // ─── Budget + mode ──────────────────────────────────────────────────────────

  fastify.put("/budget/:year", pre, async (req, reply) => {
    const { year } = yearParamSchema.parse(req.params);
    const data = setGiftBudgetSchema.parse(req.body);
    const result = await giftsService.setAnnualBudget(req.householdId!, year, data, actorCtx(req));
    return reply.send(result);
  });

  fastify.put("/mode", pre, async (req, reply) => {
    const data = setGiftPlannerModeSchema.parse(req.body);
    const { mode, syncedDiscretionaryItemId } = await giftsService.setMode(
      req.householdId!,
      data,
      actorCtx(req)
    );
    return reply.send({ mode, syncedDiscretionaryItemId });
  });

  // ─── Rollover banner ────────────────────────────────────────────────────────

  fastify.delete("/rollover-banner/:year", pre, async (req, reply) => {
    const { year } = yearParamSchema.parse(req.params);
    await giftsService.dismissRolloverNotification(
      req.householdId!,
      req.user!.userId,
      year,
      actorCtx(req)
    );
    return reply.status(204).send();
  });
}
