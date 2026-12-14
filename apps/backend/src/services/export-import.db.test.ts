import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { randomUUID } from "crypto";
import type { HouseholdExport } from "@finplan/shared";
import { prisma } from "../config/database.js";
import { createTestHousehold } from "../test/helpers/test-db.js";
import { exportService } from "./export.service.js";
import { importService } from "./import.service.js";

// Runs against the real database: a household with every export section is
// exported, imported, and exported again, which must give the same envelope.
// Row-level import errors and batch-write behaviour are in import.service.test.ts.

const households: string[] = [];
let userId: string;
let source: string;
let ownerMemberId: string;
let envelope: HouseholdExport;

const ctxFor = (householdId: string) => ({ householdId, actorId: userId, actorName: "Jane Smith" });
const portable = ({ exportedAt: _exportedAt, ...rest }: HouseholdExport) => rest;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

async function seedOwnedHousehold() {
  const id = (await createTestHousehold()).id;
  households.push(id);
  const owner = await prisma.member.create({
    data: { householdId: id, userId, name: "Jane Smith", role: "owner" },
  });
  return { id, ownerId: owner.id };
}

beforeAll(async () => {
  userId = (
    await prisma.user.create({
      data: { email: `export-${randomUUID()}@test.com`, passwordHash: "x", name: "Jane Smith" },
    })
  ).id;
  ({ id: source, ownerId: ownerMemberId } = await seedOwnedHousehold());
  const h = source;
  const john = await prisma.member.create({
    data: {
      householdId: h,
      name: "John Smith",
      dateOfBirth: day("1990-06-15"),
      retirementYear: 2055,
    },
  });
  await prisma.householdSettings.create({
    data: { householdId: h, surplusBenchmarkPct: 20, showPence: true, currentRatePct: 0.5 },
  });
  const sub = async (
    tier: "income" | "committed" | "discretionary",
    name: string,
    sortOrder: number
  ) => (await prisma.subcategory.create({ data: { householdId: h, tier, name, sortOrder } })).id;
  const income = await prisma.incomeSource.create({
    data: {
      householdId: h,
      subcategoryId: await sub("income", "Salary", 0),
      name: "Day job",
      frequency: "monthly",
      incomeType: "salary",
      dueDate: day("2026-04-01"),
      memberId: ownerMemberId,
      notes: "Primary income",
    },
  });
  const committed = await prisma.committedItem.create({
    data: {
      householdId: h,
      subcategoryId: await sub("committed", "Bills", 1),
      name: "Electric",
      dueDate: day("2026-04-01"),
      memberId: john.id,
    },
  });
  const discretionary = await prisma.discretionaryItem.create({
    data: { householdId: h, subcategoryId: await sub("discretionary", "Fun", 2), name: "Hobbies" },
  });
  // Distinct start dates keep the flat period list in a fixed order.
  await prisma.itemAmountPeriod.createMany({
    data: [
      {
        itemId: income.id,
        itemType: "income_source" as const,
        startDate: day("2025-01-01"),
        endDate: day("2025-12-31"),
        amount: 3000,
      },
      {
        itemId: income.id,
        itemType: "income_source" as const,
        startDate: day("2026-01-01"),
        amount: 3500,
      },
      {
        itemId: committed.id,
        itemType: "committed_item" as const,
        startDate: day("2026-02-01"),
        amount: 85,
      },
      {
        itemId: discretionary.id,
        itemType: "discretionary_item" as const,
        startDate: day("2026-03-01"),
        amount: 100,
        dueDate: day("2026-03-15"),
      },
    ].map((p) => ({ ...p, householdId: h })),
  });
  await prisma.asset.create({
    data: {
      householdId: h,
      name: "House",
      type: "Property",
      memberId: ownerMemberId,
      growthRatePct: 3.5,
      lastReviewedAt: day("2026-03-01"),
      balances: { create: { value: 350000, date: day("2026-03-01"), note: "Initial valuation" } },
    },
  });
  await prisma.account.create({
    data: {
      householdId: h,
      name: "Cash ISA",
      type: "Savings",
      memberId: john.id,
      isISA: true,
      isaYearContribution: 8500,
      isCashflowLinked: true,
      balances: { create: { value: 15000, date: day("2026-03-01") } },
    },
  });
  await prisma.plannerYearBudget.create({ data: { householdId: h, year: 2026, giftBudget: 1000 } });
  await prisma.giftPlannerSettings.create({ data: { householdId: h, mode: "independent" } });
  const mum = await prisma.giftPerson.create({
    data: { householdId: h, name: "Mum", notes: "Likes flowers" },
  });
  const birthday = await prisma.giftEvent.create({
    data: { householdId: h, name: "Birthday", dateType: "personal", dateMonth: 8, dateDay: 20 },
  });
  await prisma.giftAllocation.create({
    data: {
      householdId: h,
      giftPersonId: mum.id,
      giftEventId: birthday.id,
      year: 2026,
      planned: 50,
      spent: 45,
      status: "bought",
      notes: "Bouquet + card",
      dateMonth: 8,
      dateDay: 20,
    },
  });

  envelope = await exportService.buildExport(source, userId);
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { householdId: { in: households } } });
  await prisma.household.deleteMany({ where: { id: { in: households } } });
  await prisma.user.delete({ where: { id: userId } });
});

async function importNew(data: unknown) {
  const { householdId } = await importService.importHousehold(
    "ignored",
    userId,
    data,
    "create_new",
    ctxFor(source)
  );
  households.push(householdId);
  return householdId;
}

describe("export", () => {
  it("maps ids to portable names and inlines each item's periods", () => {
    expect(envelope).toMatchObject({
      schemaVersion: 3,
      members: [
        { name: "Jane Smith", role: "owner" },
        { name: "John Smith", role: "member", retirementYear: 2055 },
      ],
      incomeSources: [
        {
          subcategoryName: "Salary",
          ownerName: "Jane Smith",
          periods: [{ amount: 3000 }, { amount: 3500 }],
        },
      ],
      committedItems: [
        { subcategoryName: "Bills", ownerName: "John Smith", periods: [{ amount: 85 }] },
      ],
      discretionaryItems: [
        { subcategoryName: "Fun", ownerName: null, periods: [{ dueDate: "2026-03-15" }] },
      ],
      itemAmountPeriods: [
        {
          itemType: "income_source",
          itemName: "Day job",
          startDate: "2025-01-01",
          endDate: "2025-12-31",
        },
        { itemName: "Day job" },
        { itemType: "committed_item", itemName: "Electric" },
        { itemType: "discretionary_item", itemName: "Hobbies" },
      ],
      assets: [{ ownerName: "Jane Smith", balances: [{ value: 350000, date: "2026-03-01" }] }],
      accounts: [{ ownerName: "John Smith", isISA: true, isaYearContribution: 8500 }],
      gifts: { allocations: [{ personName: "Mum", eventName: "Birthday", spent: 45 }] },
    });
  });

  it("exports a household with no settings row as empty settings", async () => {
    const { id } = await seedOwnedHousehold();
    const bare = await exportService.buildExport(id, userId);
    expect(bare.settings).toEqual({});
    expect(bare.members).toEqual([expect.objectContaining({ name: "Jane Smith", role: "owner" })]);
  });

  it("writes one EXPORT_DATA audit row with counts for a user-requested export", async () => {
    await exportService.exportHousehold(source, userId, ctxFor(source));
    expect(
      await prisma.auditLog.findMany({ where: { householdId: source, action: "EXPORT_DATA" } })
    ).toEqual([
      expect.objectContaining({
        resource: "household",
        resourceId: source,
        actorId: userId,
        metadata: expect.objectContaining({
          counts: expect.objectContaining({ members: 2, incomeSources: 1, giftAllocations: 1 }),
        }),
      }),
    ]);
  });
});

describe.concurrent("import", () => {
  it("create_new rebuilds every section in a new household owned by the caller, auditing it", async () => {
    const copy = await importNew(envelope);

    expect(copy).not.toBe(source);
    expect(portable(await exportService.buildExport(copy, userId))).toEqual(portable(envelope));
    expect(await prisma.auditLog.findMany({ where: { householdId: copy } })).toEqual([
      expect.objectContaining({
        action: "IMPORT_DATA",
        resource: "household",
        resourceId: copy,
        actorId: userId,
        metadata: {
          counts: expect.objectContaining({ incomeSources: 1, members: 2, giftAllocations: 1 }),
        },
      }),
    ]);
  });

  it("overwrite replaces a household's data and history, keeping the caller's member", async () => {
    const { id: target, ownerId } = await seedOwnedHousehold();
    const sub = await prisma.subcategory.create({
      data: { householdId: target, tier: "income", name: "Old" },
    });
    const old = await prisma.incomeSource.create({
      data: {
        householdId: target,
        subcategoryId: sub.id,
        name: "Old job",
        frequency: "monthly",
        dueDate: day("2026-01-01"),
      },
    });
    await prisma.itemAmountPeriod.create({
      data: {
        householdId: target,
        itemType: "income_source",
        itemId: old.id,
        startDate: day("2026-01-01"),
        amount: 1,
      },
    });
    await prisma.giftPerson.create({ data: { householdId: target, name: "Old friend" } });
    await prisma.snapshot.create({ data: { householdId: target, name: "Old snapshot", data: {} } });
    await prisma.householdInvite.create({
      data: {
        householdId: target,
        email: "old@test.com",
        tokenHash: randomUUID(),
        expiresAt: new Date(),
        createdByUserId: userId,
      },
    });
    await prisma.auditLog.create({ data: { householdId: target, action: "OLD_ACTION" } });

    const result = await importService.importHousehold(
      target,
      userId,
      envelope,
      "overwrite",
      ctxFor(target)
    );

    expect(result).toEqual({ householdId: target });
    expect(portable(await exportService.buildExport(target, userId))).toEqual(portable(envelope));
    expect(await prisma.member.findFirst({ where: { householdId: target, userId } })).toMatchObject(
      { id: ownerId }
    );
    expect(await prisma.snapshot.count({ where: { householdId: target } })).toBe(0);
    expect(await prisma.householdInvite.count({ where: { householdId: target } })).toBe(0);
    expect(
      (await prisma.auditLog.findMany({ where: { householdId: target } })).map((r) => r.action)
    ).toEqual(["IMPORT_DATA"]);
  });

  it("overwrite removes members that have no user account", async () => {
    const { id: target, ownerId } = await seedOwnedHousehold();
    await prisma.member.create({ data: { householdId: target, name: "Old partner" } });

    await importService.importHousehold(target, userId, envelope, "overwrite", ctxFor(target));

    const members = await prisma.member.findMany({
      where: { householdId: target },
      orderBy: { name: "asc" },
    });
    expect(members.map((m) => m.name)).toEqual(["Jane Smith", "John Smith"]);
    expect(members.find((m) => m.userId === userId)?.id).toBe(ownerId);
  });

  it("overwrite removes a referenced accountless member whose name the file reuses", async () => {
    const { id: target, ownerId } = await seedOwnedHousehold();
    // An accountless "John Smith" that owns an item and is an invite
    // placeholder: the import's own "John Smith" must replace it.
    const stale = await prisma.member.create({
      data: { householdId: target, name: "John Smith" },
    });
    await prisma.account.create({
      data: { householdId: target, memberId: stale.id, name: "Old savings", type: "Savings" },
    });
    await prisma.householdInvite.create({
      data: {
        householdId: target,
        email: "old@test.com",
        tokenHash: randomUUID(),
        expiresAt: new Date(),
        createdByUserId: userId,
        memberId: stale.id,
      },
    });

    await importService.importHousehold(target, userId, envelope, "overwrite", ctxFor(target));

    expect(await prisma.member.findUnique({ where: { id: stale.id } })).toBeNull();
    expect(await prisma.account.count({ where: { memberId: stale.id } })).toBe(0);
    expect(await prisma.member.findFirst({ where: { householdId: target, userId } })).toMatchObject(
      { id: ownerId }
    );
    expect(portable(await exportService.buildExport(target, userId))).toEqual(portable(envelope));
  });

  it("imports a version 2 file, writing its 'annual' income frequency as 'yearly'", async () => {
    const v2 = {
      ...envelope,
      schemaVersion: 2,
      incomeSources: envelope.incomeSources.map((s) => ({ ...s, frequency: "annual" })),
    };
    const copy = await importNew(v2);
    expect(
      await prisma.incomeSource.findFirstOrThrow({ where: { householdId: copy } })
    ).toMatchObject({
      frequency: "yearly",
    });
  });

  it("imports an older export that still carries the retired ISA year-start settings", async () => {
    const legacy = {
      ...envelope,
      settings: { ...envelope.settings, isaYearStartMonth: 4, isaYearStartDay: 6 },
    };
    const copy = await importNew(legacy);
    expect(
      await prisma.householdSettings.findUniqueOrThrow({ where: { householdId: copy } })
    ).toMatchObject({
      surplusBenchmarkPct: 20,
    });
  });
});
