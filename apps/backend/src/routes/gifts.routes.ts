import type { FastifyInstance } from "fastify";
import { authMiddleware } from "../middleware/auth.middleware.js";
import { giftsService } from "../services/gifts.service.js";
import { actorCtx } from "../lib/actor-ctx.js";
import { defineRoute } from "../lib/define-route.js";

export async function giftsRoutes(fastify: FastifyInstance) {
  const pre = { preHandler: [authMiddleware] };

  // ─── Reads ──────────────────────────────────────────────────────────────────

  defineRoute(fastify, "GET /api/gifts/settings", pre, async ({ req }) =>
    giftsService.getPlannerSettings(req.householdId!)
  );

  defineRoute(fastify, "GET /api/gifts/state", pre, async ({ req, query }) =>
    giftsService.openPlannerState(req.householdId!, query.year, req.user!.userId)
  );

  defineRoute(fastify, "GET /api/gifts/people/:id", pre, async ({ req, params, query }) =>
    giftsService.getPersonDetail(req.householdId!, params.id, query.year)
  );

  defineRoute(fastify, "GET /api/gifts/upcoming", pre, async ({ req, query }) =>
    giftsService.getUpcoming(req.householdId!, query.year)
  );

  defineRoute(fastify, "GET /api/gifts/years", pre, async ({ req }) =>
    giftsService.listYearsWithData(req.householdId!)
  );

  defineRoute(fastify, "GET /api/gifts/config/people", pre, async ({ req, query }) =>
    giftsService.listPeopleForConfig(req.householdId!, query.filter ?? "all", query.year)
  );

  defineRoute(fastify, "GET /api/gifts/config/events", pre, async ({ req }) =>
    giftsService.listEventsForConfig(req.householdId!)
  );

  defineRoute(fastify, "GET /api/gifts/config/quick-add-matrix", pre, async ({ req, query }) =>
    giftsService.getQuickAddMatrix(req.householdId!, query.year)
  );

  // ─── People mutations ───────────────────────────────────────────────────────

  defineRoute(fastify, "POST /api/gifts/people", pre, async ({ req, reply, body }) => {
    const person = await giftsService.createPerson(req.householdId!, body, actorCtx(req));
    return reply.status(201).send(person);
  });

  defineRoute(fastify, "PATCH /api/gifts/people/:id", pre, async ({ req, params, body }) =>
    giftsService.updatePerson(req.householdId!, params.id, body, actorCtx(req))
  );

  defineRoute(fastify, "DELETE /api/gifts/people/:id", pre, async ({ req, reply, params }) => {
    await giftsService.deletePerson(req.householdId!, params.id, actorCtx(req));
    return reply.status(204).send();
  });

  // ─── Event mutations ────────────────────────────────────────────────────────

  defineRoute(fastify, "POST /api/gifts/events", pre, async ({ req, reply, body }) => {
    const event = await giftsService.createEvent(req.householdId!, body, actorCtx(req));
    return reply.status(201).send(event);
  });

  defineRoute(fastify, "PATCH /api/gifts/events/:id", pre, async ({ req, params, body }) =>
    giftsService.updateEvent(req.householdId!, params.id, body, actorCtx(req))
  );

  defineRoute(fastify, "DELETE /api/gifts/events/:id", pre, async ({ req, reply, params }) => {
    await giftsService.deleteEvent(req.householdId!, params.id, actorCtx(req));
    return reply.status(204).send();
  });

  // ─── Allocation mutations ───────────────────────────────────────────────────

  defineRoute(
    fastify,
    "PUT /api/gifts/allocations/:personId/:eventId/:year",
    pre,
    async ({ req, params, body }) =>
      giftsService.upsertAllocation(
        req.householdId!,
        params.personId,
        params.eventId,
        params.year,
        body,
        actorCtx(req)
      )
  );

  defineRoute(fastify, "POST /api/gifts/allocations/bulk", pre, async ({ req, body }) =>
    giftsService.bulkUpsertAllocations(req.householdId!, body, actorCtx(req))
  );

  // ─── Budget + mode ──────────────────────────────────────────────────────────

  defineRoute(fastify, "PUT /api/gifts/budget/:year", pre, async ({ req, params, body }) =>
    giftsService.setAnnualBudget(req.householdId!, params.year, body, actorCtx(req))
  );

  defineRoute(fastify, "PUT /api/gifts/mode", pre, async ({ req, body }) => {
    const { mode, syncedDiscretionaryItemId } = await giftsService.setMode(
      req.householdId!,
      body,
      actorCtx(req)
    );
    return { mode, syncedDiscretionaryItemId };
  });

  // ─── Rollover banner ────────────────────────────────────────────────────────

  defineRoute(
    fastify,
    "DELETE /api/gifts/rollover-banner/:year",
    pre,
    async ({ req, reply, params }) => {
      await giftsService.dismissRolloverNotification(
        req.householdId!,
        req.user!.userId,
        params.year,
        actorCtx(req)
      );
      return reply.status(204).send();
    }
  );
}
