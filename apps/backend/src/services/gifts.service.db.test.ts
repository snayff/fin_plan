import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { randomUUID } from "crypto";
import type { UpsertGiftAllocationInput } from "@finplan/shared";
import { prisma } from "../config/database.js";
import { createTestHousehold } from "../test/helpers/test-db.js";
import { ConflictError, NotFoundError, ValidationError } from "../utils/errors.js";
import { giftsService } from "./gifts.service.js";

// Runs against the real database. Branches only a mocked client can reach (a
// P2002 rollover race, a failure part-way through a rollover) are in
// gifts.service.test.ts.

const YEAR = new Date().getFullYear();
const THIS_MONTH = new Date().getMonth() + 1;
const households: string[] = [];
const users: string[] = [];

async function household(opts: { giftsSubcategory?: boolean } = {}) {
  const id = (await createTestHousehold()).id;
  households.push(id);
  if (opts.giftsSubcategory) {
    await prisma.subcategory.create({
      data: { householdId: id, tier: "discretionary", name: "Gifts" },
    });
  }
  return id;
}

const ctxFor = (householdId: string) => ({
  householdId,
  actorId: "test-actor",
  actorName: "Jane Smith",
});

const auditRows = (householdId: string) =>
  prisma.auditLog.findMany({ where: { householdId }, orderBy: { createdAt: "asc" } });

const person = (householdId: string, name: string, memberId?: string) =>
  prisma.giftPerson.create({ data: { householdId, name, memberId } });

const event = (householdId: string, name: string, date?: { month: number; day: number }) =>
  prisma.giftEvent.create({
    data: date
      ? { householdId, name, dateType: "shared", dateMonth: date.month, dateDay: date.day }
      : { householdId, name, dateType: "personal" },
  });

/** The planner-owned Gifts item's amount for the year, or null if there is none. */
async function syncedAmount(householdId: string) {
  const settings = await prisma.giftPlannerSettings.findUniqueOrThrow({ where: { householdId } });
  if (!settings.syncedDiscretionaryItemId) return null;
  const period = await prisma.itemAmountPeriod.findFirst({
    where: {
      householdId,
      itemId: settings.syncedDiscretionaryItemId,
      startDate: new Date(Date.UTC(YEAR, 0, 1)),
    },
  });
  return period?.amount ?? null;
}

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { householdId: { in: households } } });
  await prisma.household.deleteMany({ where: { id: { in: households } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
});

describe.concurrent("getOrCreateSettings", () => {
  const rows = (householdId: string) =>
    prisma.giftPlannerSettings.findMany({ where: { householdId } });

  it("creates one synced row when concurrent calls race on a fresh household", async () => {
    const h = await household();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => giftsService.getOrCreateSettings(h))
    );
    const stored = await rows(h);
    expect(stored).toHaveLength(1);
    expect(stored[0]!.mode).toBe("synced");
    expect(new Set(results.map((r) => r.id))).toEqual(new Set([stored[0]!.id]));
  });

  it("creates one row when concurrent transactions race on a fresh household", async () => {
    const h = await household();
    await Promise.all(
      Array.from({ length: 5 }, () =>
        prisma.$transaction((tx) => giftsService.getOrCreateSettings(h, tx))
      )
    );
    expect(await rows(h)).toHaveLength(1);
  });

  it("returns an existing row unchanged rather than resetting it", async () => {
    const h = await household();
    const existing = await prisma.giftPlannerSettings.create({
      data: { householdId: h, mode: "independent", syncedDiscretionaryItemId: "item-1" },
    });
    const returned = await giftsService.getOrCreateSettings(h);
    expect(returned).toEqual(existing);
    expect(await rows(h)).toEqual([existing]);
  });
});

describe.concurrent("people and events", () => {
  it("creates, updates and deletes a person, auditing each step", async () => {
    const h = await household();
    const p = await giftsService.createPerson(h, { name: "Mum", notes: "books" }, ctxFor(h));
    await giftsService.updatePerson(h, p.id, { name: "Mother" }, ctxFor(h));
    expect(await giftsService.listPeople(h)).toEqual([
      expect.objectContaining({ id: p.id, name: "Mother", notes: "books" }),
    ]);
    await giftsService.deletePerson(h, p.id, ctxFor(h));
    expect(await giftsService.listPeople(h)).toEqual([]);
    expect(await auditRows(h)).toEqual(
      ["CREATE_GIFT_PERSON", "UPDATE_GIFT_PERSON", "DELETE_GIFT_PERSON"].map((action) =>
        expect.objectContaining({
          action,
          resource: "gift-person",
          resourceId: p.id,
          actorId: "test-actor",
        })
      )
    );
  });

  it("creates, updates and deletes an event, auditing each step", async () => {
    const h = await household();
    const e = await giftsService.createEvent(
      h,
      { name: "Graduation", dateType: "shared", dateMonth: 7, dateDay: 1 },
      ctxFor(h)
    );
    expect(e).toMatchObject({ dateMonth: 7, dateDay: 1, isLocked: false });
    await giftsService.updateEvent(h, e.id, { name: "Leaving do" }, ctxFor(h));
    expect(await giftsService.listEvents(h)).toEqual([
      expect.objectContaining({ name: "Leaving do" }),
    ]);
    await giftsService.deleteEvent(h, e.id, ctxFor(h));
    expect(await giftsService.listEvents(h)).toEqual([]);
    expect((await auditRows(h)).map((r) => [r.action, r.resource, r.resourceId])).toEqual([
      ["CREATE_GIFT_EVENT", "gift-event", e.id],
      ["UPDATE_GIFT_EVENT", "gift-event", e.id],
      ["DELETE_GIFT_EVENT", "gift-event", e.id],
    ]);
  });

  it("seeds the seven locked events once, in order", async () => {
    const h = await household();
    await giftsService.seedLockedEventsIfMissing(h);
    await giftsService.seedLockedEventsIfMissing(h);
    const events = await giftsService.listEventsForConfig(h);
    expect(events.map((e) => e.name)).toEqual([
      "Birthday",
      "Wedding Anniversary",
      "Valentine's Day",
      "Mother's Day",
      "Easter",
      "Father's Day",
      "Christmas",
    ]);
    expect(events.every((e) => e.isLocked)).toBe(true);
    expect(events[0]).toMatchObject({ dateType: "personal", dateMonth: null, dateDay: null });
    expect(events[6]).toMatchObject({ dateType: "shared", dateMonth: 12, dateDay: 25 });
  });

  it("lets a locked event's date be overridden", async () => {
    const h = await household();
    await giftsService.seedLockedEventsIfMissing(h);
    const mothersDay = await prisma.giftEvent.findFirstOrThrow({
      where: { householdId: h, name: "Mother's Day" },
    });
    await giftsService.updateEvent(h, mothersDay.id, { dateMonth: 3, dateDay: 22 }, ctxFor(h));
    expect(
      await prisma.giftEvent.findUniqueOrThrow({ where: { id: mothersDay.id } })
    ).toMatchObject({
      dateMonth: 3,
      dateDay: 22,
    });
  });
});

describe.concurrent("rejections", () => {
  let h: string;
  let personId: string;
  let lockedId: string;
  let memberPersonId: string;
  let foreignPersonId: string;
  let foreignMemberId: string;
  let eventId: string;

  beforeAll(async () => {
    h = await household();
    const other = await household();
    personId = (await person(h, "Mum")).id;
    eventId = (await event(h, "Party")).id;
    await giftsService.seedLockedEventsIfMissing(h);
    lockedId = (
      await prisma.giftEvent.findFirstOrThrow({ where: { householdId: h, name: "Christmas" } })
    ).id;
    const member = await prisma.member.create({ data: { householdId: h, name: "Jane Smith" } });
    memberPersonId = (await person(h, "Jane Smith", member.id)).id;
    foreignPersonId = (await person(other, "Dad")).id;
    foreignMemberId = (
      await prisma.member.create({ data: { householdId: other, name: "John Smith" } })
    ).id;
  });

  const ctx = () => ctxFor(h);
  const cases: Array<[string, () => Promise<unknown>, new (message: string) => Error]> = [
    [
      "a duplicate person name",
      () => giftsService.createPerson(h, { name: "Mum" }, ctx()),
      ConflictError,
    ],
    [
      "a duplicate event name",
      () => giftsService.createEvent(h, { name: "Party", dateType: "personal" }, ctx()),
      ConflictError,
    ],
    [
      "renaming a locked event",
      () => giftsService.updateEvent(h, lockedId, { name: "Xmas" }, ctx()),
      ValidationError,
    ],
    [
      "deleting a locked event",
      () => giftsService.deleteEvent(h, lockedId, ctx()),
      ValidationError,
    ],
    [
      "deleting a household member",
      () => giftsService.deletePerson(h, memberPersonId, ctx()),
      ValidationError,
    ],
    [
      "another household's person",
      () => giftsService.updatePerson(h, foreignPersonId, { name: "x" }, ctx()),
      NotFoundError,
    ],
    [
      "a past-year allocation",
      () => giftsService.upsertAllocation(h, personId, eventId, YEAR - 1, { planned: 10 }, ctx()),
      ValidationError,
    ],
    [
      "an allocation for another household's person",
      () =>
        giftsService.upsertAllocation(h, foreignPersonId, eventId, YEAR, { planned: 10 }, ctx()),
      NotFoundError,
    ],
    [
      "a past-year bulk cell",
      () =>
        giftsService.bulkUpsertAllocations(
          h,
          { cells: [{ personId, eventId, year: YEAR - 1, planned: 10 }] },
          ctx()
        ),
      ValidationError,
    ],
    [
      "a bulk cell for another household's person",
      () =>
        giftsService.bulkUpsertAllocations(
          h,
          { cells: [{ personId: foreignPersonId, eventId, year: YEAR, planned: 10 }] },
          ctx()
        ),
      NotFoundError,
    ],
    [
      "a bulk cell for another household's member",
      () =>
        giftsService.bulkUpsertAllocations(
          h,
          { cells: [{ personId: `member:${foreignMemberId}`, eventId, year: YEAR, planned: 10 }] },
          ctx()
        ),
      NotFoundError,
    ],
    [
      "a past-year budget",
      () => giftsService.setAnnualBudget(h, YEAR - 1, { annualBudget: 1 }, ctx()),
      ValidationError,
    ],
    [
      "a synced budget with no Gifts subcategory",
      () => giftsService.setAnnualBudget(h, YEAR, { annualBudget: 1 }, ctx()),
      NotFoundError,
    ],
    [
      "the detail of another household's member",
      () => giftsService.getPersonDetail(h, `member:${foreignMemberId}`, YEAR),
      NotFoundError,
    ],
  ];

  it.each(cases)("rejects %s", async (_label, run, error) => {
    await expect(run()).rejects.toThrow(error);
  });

  it("switching mode without a Gifts subcategory is not found", async () => {
    await expect(giftsService.setMode(h, { mode: "independent" }, ctx())).rejects.toThrow(
      NotFoundError
    );
  });
});

// Each test writes its own person/event cell, so they can run concurrently.
describe.concurrent("allocations", () => {
  let h: string;
  let personId: string;

  beforeAll(async () => {
    h = await household();
    personId = (await person(h, "Mum")).id;
  });

  /** Upsert twice into a fresh cell: the first call creates it, the second updates it. */
  async function upsertTwice(input: UpsertGiftAllocationInput, forPerson = personId) {
    const eventId = (await event(h, randomUUID())).id;
    await giftsService.upsertAllocation(h, forPerson, eventId, YEAR, { planned: 10 }, ctxFor(h));
    return giftsService.upsertAllocation(h, forPerson, eventId, YEAR, input, ctxFor(h));
  }

  const statuses: Array<[UpsertGiftAllocationInput, string]> = [
    [{ spent: 25 }, "bought"],
    [{ spent: 0 }, "bought"],
    [{ spent: null }, "planned"],
    [{ spent: 25, status: "skipped" }, "skipped"],
  ];

  it.each(statuses)("upsertAllocation %o leaves the status %s", async (input, status) => {
    const allocation = await upsertTwice(input);
    expect(allocation).toMatchObject({
      householdId: h,
      giftPersonId: personId,
      year: YEAR,
      status,
    });
  });

  it("audits an upsert with the allocation id and the change", async () => {
    const a = await upsertTwice({ planned: 50 });
    const rows = await prisma.auditLog.findMany({
      where: { householdId: h, resourceId: a.id },
      orderBy: { createdAt: "asc" },
    });
    expect(rows.map((r) => r.action)).toEqual(["UPSERT_GIFT_ALLOCATION", "UPSERT_GIFT_ALLOCATION"]);
    expect(rows[1]!.changes).toContainEqual({ field: "planned", before: 10, after: 50 });
  });

  it("creates the gift person behind a household member once, then reuses it", async () => {
    const member = await prisma.member.create({ data: { householdId: h, name: "Jane Smith" } });
    const again = await upsertTwice({ planned: 7 }, `member:${member.id}`);
    const created = await prisma.giftPerson.findMany({
      where: { householdId: h, memberId: member.id },
    });
    expect(created).toEqual([expect.objectContaining({ id: again.giftPersonId })]);
    expect(again.planned).toBe(7);
  });
});

// The bulk save is one INSERT ... ON CONFLICT statement, which only a real
// database can check.
describe.concurrent("bulkUpsertAllocations", () => {
  it("creates new allocations and updates existing ones in one save", async () => {
    const h = await household();
    const personId = (await person(h, "Mum")).id;
    const eventId = (await event(h, "Birthday")).id;
    const existing = await prisma.giftAllocation.create({
      data: {
        householdId: h,
        giftPersonId: personId,
        giftEventId: eventId,
        year: YEAR,
        planned: 10,
      },
    });

    const result = await giftsService.bulkUpsertAllocations(
      h,
      {
        cells: [
          { personId, eventId, year: YEAR, planned: 25 },
          { personId, eventId, year: YEAR + 1, planned: 40 },
        ],
      },
      ctxFor(h)
    );

    expect(result).toEqual({ count: 2 });
    const rows = await prisma.giftAllocation.findMany({
      where: { householdId: h },
      orderBy: { year: "asc" },
    });
    expect(rows).toEqual([
      expect.objectContaining({ id: existing.id, year: YEAR, planned: 25, status: "planned" }),
      expect.objectContaining({ year: YEAR + 1, planned: 40, status: "planned", spent: null }),
    ]);
    expect(rows[0]!.updatedAt.getTime()).toBeGreaterThan(existing.updatedAt.getTime());
    expect(await auditRows(h)).toEqual([
      expect.objectContaining({
        action: "UPSERT_GIFT_ALLOCATIONS",
        changes: [
          { field: "created", after: 1 },
          { field: "updated", after: 1 },
        ],
      }),
    ]);
  });

  it("keeps the last value of a cell given twice", async () => {
    const h = await household();
    const personId = (await person(h, "Mum")).id;
    const eventId = (await event(h, "Birthday")).id;
    const result = await giftsService.bulkUpsertAllocations(
      h,
      {
        cells: [
          { personId, eventId, year: YEAR, planned: 25 },
          { personId, eventId, year: YEAR, planned: 40 },
        ],
      },
      ctxFor(h)
    );
    expect(result).toEqual({ count: 1 });
    expect(await prisma.giftAllocation.findMany({ where: { householdId: h } })).toEqual([
      expect.objectContaining({ planned: 40 }),
    ]);
  });

  it("creates the gift person behind a household member in the same save", async () => {
    const h = await household();
    const eventId = (await event(h, "Birthday")).id;
    const member = await prisma.member.create({ data: { householdId: h, name: "Jane Smith" } });

    await giftsService.bulkUpsertAllocations(
      h,
      { cells: [{ personId: `member:${member.id}`, eventId, year: YEAR, planned: 15 }] },
      ctxFor(h)
    );

    const created = await prisma.giftPerson.findFirstOrThrow({
      where: { householdId: h, memberId: member.id },
    });
    const allocation = await prisma.giftAllocation.findFirstOrThrow({ where: { householdId: h } });
    expect(allocation).toMatchObject({ giftPersonId: created.id, planned: 15 });
  });
});

describe.concurrent("budget and mode", () => {
  it("independent mode stores only the year budget, auditing each change", async () => {
    const h = await household();
    await prisma.giftPlannerSettings.create({ data: { householdId: h, mode: "independent" } });
    await giftsService.setAnnualBudget(h, YEAR, { annualBudget: 900 }, ctxFor(h));
    await giftsService.setAnnualBudget(h, YEAR, { annualBudget: 1500 }, ctxFor(h));

    const budget = await prisma.plannerYearBudget.findUniqueOrThrow({
      where: { householdId_year: { householdId: h, year: YEAR } },
    });
    expect(budget.giftBudget).toBe(1500);
    expect(await prisma.discretionaryItem.count({ where: { householdId: h } })).toBe(0);
    expect(await auditRows(h)).toEqual([
      expect.objectContaining({
        action: "SET_GIFT_BUDGET",
        resource: "year-budget",
        resourceId: budget.id,
      }),
      expect.objectContaining({ changes: [{ field: "giftBudget", before: 900, after: 1500 }] }),
    ]);
  });

  it("synced mode creates the planner-owned item on first save, then keeps its amount in step", async () => {
    const h = await household({ giftsSubcategory: true });
    await giftsService.setAnnualBudget(h, YEAR, { annualBudget: 1500 }, ctxFor(h));

    const item = await prisma.discretionaryItem.findFirstOrThrow({ where: { householdId: h } });
    // An annual budget is stored as yearly, so the waterfall divides it by 12.
    expect(item).toMatchObject({ name: "Gifts", spendType: "yearly", isPlannerOwned: true });
    expect(await prisma.subcategory.findFirstOrThrow({ where: { householdId: h } })).toMatchObject({
      lockedByPlanner: true,
    });
    expect(await giftsService.getPlannerSettings(h)).toEqual({
      mode: "synced",
      syncedDiscretionaryItemId: item.id,
    });
    expect(await syncedAmount(h)).toBe(1500);

    await giftsService.setAnnualBudget(h, YEAR, { annualBudget: 1800 }, ctxFor(h));
    expect(await prisma.discretionaryItem.count({ where: { householdId: h } })).toBe(1);
    expect(await syncedAmount(h)).toBe(1800);
  });

  it("switching mode creates and removes the planner-owned item, auditing real changes only", async () => {
    const h = await household({ giftsSubcategory: true });
    await prisma.giftPlannerSettings.create({ data: { householdId: h, mode: "independent" } });
    await prisma.plannerYearBudget.create({
      data: { householdId: h, year: YEAR, giftBudget: 800 },
    });

    await giftsService.setMode(h, { mode: "synced" }, ctxFor(h));
    expect(await syncedAmount(h)).toBe(800);
    await giftsService.setMode(h, { mode: "synced" }, ctxFor(h));

    await giftsService.setMode(h, { mode: "independent" }, ctxFor(h));
    expect(await giftsService.getPlannerSettings(h)).toEqual({
      mode: "independent",
      syncedDiscretionaryItemId: null,
    });
    expect(await prisma.discretionaryItem.count({ where: { householdId: h } })).toBe(0);
    expect(await prisma.itemAmountPeriod.count({ where: { householdId: h } })).toBe(0);
    expect(await prisma.subcategory.findFirstOrThrow({ where: { householdId: h } })).toMatchObject({
      lockedByPlanner: false,
    });

    const settings = await prisma.giftPlannerSettings.findUniqueOrThrow({
      where: { householdId: h },
    });
    expect((await auditRows(h)).map((r) => [r.action, r.resourceId, r.changes])).toEqual([
      [
        "UPDATE_GIFT_MODE",
        settings.id,
        [{ field: "mode", before: "independent", after: "synced" }],
      ],
      [
        "UPDATE_GIFT_MODE",
        settings.id,
        [{ field: "mode", before: "synced", after: "independent" }],
      ],
    ]);
  });
});

describe.concurrent("reads", () => {
  const userId = "reader";
  let h: string;
  let mum: string;
  let jane: string;
  let unlinkedMember: string;
  let linkedMember: string;
  let christmas: string;
  let birthday: string;

  beforeAll(async () => {
    h = await household();
    // Created up front: concurrent reads would race to create the settings.
    await prisma.giftPlannerSettings.create({ data: { householdId: h } });
    linkedMember = (await prisma.member.create({ data: { householdId: h, name: "Jane Smith" } }))
      .id;
    unlinkedMember = (await prisma.member.create({ data: { householdId: h, name: "John Smith" } }))
      .id;
    mum = (await prisma.giftPerson.create({ data: { householdId: h, name: "Mum", sortOrder: 0 } }))
      .id;
    jane = (
      await prisma.giftPerson.create({
        data: { householdId: h, name: "Jane Smith", sortOrder: 1, memberId: linkedMember },
      })
    ).id;
    christmas = (await event(h, "Christmas", { month: 12, day: 25 })).id;
    birthday = (await event(h, "Birthday")).id;
    const wedding = (await event(h, "Wedding")).id;
    const alloc = (giftPersonId: string, giftEventId: string, data: object) => ({
      householdId: h,
      giftPersonId,
      giftEventId,
      year: YEAR,
      ...data,
    });
    await prisma.giftAllocation.createMany({
      data: [
        alloc(mum, christmas, { planned: 100, spent: 90, status: "bought" }),
        alloc(mum, birthday, { planned: 50, dateMonth: THIS_MONTH, dateDay: 12 }),
        alloc(mum, wedding, { planned: 5, status: "skipped" }),
        alloc(jane, christmas, { planned: 200, spent: 250, status: "bought" }),
        alloc(jane, wedding, { planned: 20 }),
      ],
    });
    await prisma.plannerYearBudget.createMany({
      data: [
        { householdId: h, year: YEAR, giftBudget: 300 },
        { householdId: h, year: YEAR - 1, giftBudget: 100 },
      ],
    });
  });

  it("getPlannerState totals the year, per person, with members lacking a gift person", async () => {
    const state = await giftsService.getPlannerState(h, YEAR, userId);
    expect(state).toMatchObject({
      mode: "synced",
      year: YEAR,
      isReadOnly: false,
      rolloverPending: true,
      budget: {
        annualBudget: 300,
        planned: 375,
        spent: 340,
        plannedOverBudgetBy: 75,
        spentOverBudgetBy: 40,
      },
    });
    expect(state.people).toEqual([
      expect.objectContaining({
        id: mum,
        isHouseholdMember: false,
        plannedTotal: 155,
        spentTotal: 90,
        plannedCount: 1,
        boughtCount: 1,
        hasOverspend: false,
      }),
      expect.objectContaining({ id: jane, isHouseholdMember: true, hasOverspend: true }),
      expect.objectContaining({
        id: `member:${unlinkedMember}`,
        isHouseholdMember: true,
        plannedTotal: 0,
      }),
    ]);
  });

  it("getPlannerState marks a prior year read-only with no rollover pending", async () => {
    const state = await giftsService.getPlannerState(h, YEAR - 1, userId);
    expect(state).toMatchObject({
      isReadOnly: true,
      rolloverPending: false,
      budget: { annualBudget: 100 },
    });
  });

  it("getPersonDetail joins every event, resolving dates and filling gaps", async () => {
    const detail = await giftsService.getPersonDetail(h, mum, YEAR);
    expect(detail.person).toMatchObject({
      id: mum,
      plannedTotal: 155,
      boughtCount: 1,
      hasOverspend: false,
    });
    const byEvent = new Map(detail.allocations.map((a) => [a.giftEventId, a]));
    expect(byEvent.get(christmas)).toMatchObject({
      eventName: "Christmas",
      resolvedMonth: 12,
      resolvedDay: 25,
    });
    expect(byEvent.get(birthday)).toMatchObject({ resolvedMonth: THIS_MONTH, resolvedDay: 12 });

    const janeDetail = await giftsService.getPersonDetail(h, jane, YEAR);
    expect(janeDetail.allocations.find((a) => a.giftEventId === birthday)).toMatchObject({
      id: null,
      planned: 0,
      status: "planned",
    });
  });

  it("getPersonDetail resolves a member id to its gift person, or synthesises an empty one", async () => {
    const linked = await giftsService.getPersonDetail(h, `member:${linkedMember}`, YEAR);
    expect(linked.person).toMatchObject({ id: jane, isHouseholdMember: true, hasOverspend: true });

    const virtual = await giftsService.getPersonDetail(h, `member:${unlinkedMember}`, YEAR);
    expect(virtual.person).toMatchObject({
      id: `member:${unlinkedMember}`,
      name: "John Smith",
      isHouseholdMember: true,
      plannedTotal: 0,
    });
    const byEvent = new Map(virtual.allocations.map((a) => [a.giftEventId, a]));
    expect(byEvent.size).toBe(3);
    expect(byEvent.get(christmas)).toMatchObject({ id: null, resolvedMonth: 12, resolvedDay: 25 });
    expect(byEvent.get(birthday)).toMatchObject({ resolvedMonth: null, resolvedDay: null });
  });

  it("getUpcoming groups by month, collapsing shared dates and skipping skipped gifts", async () => {
    const view = await giftsService.getUpcoming(h, YEAR);
    const months = [...new Set([THIS_MONTH, 12])].sort((a, b) => a - b);
    expect(view.groups.map((g) => g.month)).toEqual([...months, 0]);
    const rows = view.groups.flatMap((g) => g.rows);
    expect(rows.find((r) => r.eventId === christmas)).toMatchObject({
      plannedTotal: 300,
      spentTotal: 340,
      recipients: [expect.anything(), expect.anything()],
    });
    expect(view.groups.at(-1)!.rows).toEqual([
      expect.objectContaining({
        eventName: "Wedding",
        recipients: [expect.objectContaining({ personId: jane })],
      }),
    ]);
    expect(view.callouts.thisMonth.total).toBe(50 + (THIS_MONTH === 12 ? 300 : 0));
    expect(view.callouts.dateless).toEqual({ count: 1, total: 20 });
  });

  it("listPeopleForConfig counts statuses and merges members by filter", async () => {
    const all = await giftsService.listPeopleForConfig(h, "all", YEAR);
    expect(all).toEqual([
      expect.objectContaining({ id: mum, plannedCount: 1, boughtCount: 1 }),
      expect.objectContaining({ id: jane, plannedCount: 1, boughtCount: 1 }),
      expect.objectContaining({ id: `member:${unlinkedMember}`, plannedCount: 0 }),
    ]);
    expect((await giftsService.listPeopleForConfig(h, "household", YEAR)).map((p) => p.id)).toEqual(
      [jane, `member:${unlinkedMember}`]
    );
    expect(
      (await giftsService.listPeopleForConfig(h, "non-household", YEAR)).map((p) => p.id)
    ).toEqual([mum]);
  });

  it("getQuickAddMatrix returns people, events, allocations and the budget", async () => {
    const matrix = await giftsService.getQuickAddMatrix(h, YEAR);
    expect(matrix.people.map((p) => p.id)).toEqual([mum, jane, `member:${unlinkedMember}`]);
    expect(matrix.events).toHaveLength(3);
    expect(matrix.allocations).toHaveLength(5);
    expect(matrix.budget).toEqual({ annual: 300, currentPlanned: 375 });

    const empty = await giftsService.getQuickAddMatrix(await household(), YEAR);
    expect(empty).toEqual({
      people: [],
      events: [],
      allocations: [],
      budget: { annual: 0, currentPlanned: 0 },
    });
  });

  it("listYearsWithData lists budget years, newest first", async () => {
    expect(await giftsService.listYearsWithData(h)).toEqual([YEAR, YEAR - 1]);
  });

  it("a dismissed rollover is no longer pending for that user, and is audited", async () => {
    const dismisser = (
      await prisma.user.create({
        data: { email: `gifts-${randomUUID()}@test.com`, passwordHash: "x", name: "Jane Smith" },
      })
    ).id;
    users.push(dismisser);
    await giftsService.dismissRolloverNotification(h, dismisser, YEAR, ctxFor(h));
    expect((await giftsService.getPlannerState(h, YEAR, dismisser)).rolloverPending).toBe(false);
    const dismissal = await prisma.giftRolloverDismissal.findFirstOrThrow({
      where: { householdId: h },
    });
    expect((await auditRows(h)).at(-1)).toMatchObject({
      action: "DISMISS_GIFT_ROLLOVER",
      resource: "gift-settings",
      resourceId: dismissal.id,
    });
  });
});

describe.concurrent("year rollover", () => {
  it("copies last year's budget and allocations into this year, once", async () => {
    const h = await household();
    await prisma.giftPlannerSettings.create({ data: { householdId: h, mode: "independent" } });
    await prisma.plannerYearBudget.create({
      data: { householdId: h, year: YEAR - 1, giftBudget: 700 },
    });
    const personId = (await person(h, "Mum")).id;
    const eventId = (await event(h, "Birthday")).id;
    await prisma.giftAllocation.create({
      data: {
        householdId: h,
        giftPersonId: personId,
        giftEventId: eventId,
        year: YEAR - 1,
        planned: 25,
        spent: 30,
        status: "bought",
        notes: "books",
        dateMonth: 4,
        dateDay: 12,
      },
    });

    expect(await giftsService.runRolloverIfNeeded(h, YEAR)).toBe(true);
    expect(await giftsService.runRolloverIfNeeded(h, YEAR)).toBe(false);

    expect(
      await prisma.plannerYearBudget.findUniqueOrThrow({
        where: { householdId_year: { householdId: h, year: YEAR } },
      })
    ).toMatchObject({ giftBudget: 700 });
    expect(await prisma.giftAllocation.findMany({ where: { householdId: h, year: YEAR } })).toEqual(
      [
        expect.objectContaining({
          giftPersonId: personId,
          giftEventId: eventId,
          planned: 25,
          spent: null,
          status: "planned",
          notes: "books",
          dateMonth: 4,
          dateDay: 12,
        }),
      ]
    );
  });

  it("does nothing for another year or with no prior budget", async () => {
    const h = await household();
    expect(await giftsService.runRolloverIfNeeded(h, YEAR - 1)).toBe(false);
    expect(await giftsService.runRolloverIfNeeded(h, YEAR)).toBe(false);
    expect(await prisma.plannerYearBudget.count({ where: { householdId: h } })).toBe(0);
  });

  it("openPlannerState seeds the locked events and rolls a synced budget over first", async () => {
    const h = await household({ giftsSubcategory: true });
    await prisma.plannerYearBudget.create({
      data: { householdId: h, year: YEAR - 1, giftBudget: 750 },
    });

    const state = await giftsService.openPlannerState(h, YEAR, "test-user");

    expect(state).toMatchObject({
      mode: "synced",
      rolloverPending: true,
      budget: { annualBudget: 750 },
    });
    expect(await prisma.giftEvent.count({ where: { householdId: h, isLocked: true } })).toBe(7);
    expect(await syncedAmount(h)).toBe(750);
  });
});
