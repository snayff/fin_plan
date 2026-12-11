import { describe, it, expect, mock, beforeEach } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";
import { buildMember } from "../test/fixtures";

mock.module("../config/database", () => ({ prisma: prismaMock }));

import { importService } from "./import.service";

const TEST_CTX = { householdId: "household-1", actorId: "u1", actorName: "Tester" };

const ISO = "2026-01-01T00:00:00.000Z";

/**
 * A fully-populated export envelope exercising every restore section. It is a
 * version 2 file, with the sections older exports carry (waterfallHistory,
 * purchaseItems, purchaseBudget), which import ignores.
 */
function fullExport() {
  return {
    schemaVersion: 2 as const,
    exportedAt: ISO,
    household: { name: "Imported Household" },
    settings: { surplusBenchmarkPct: 10, showPence: true },
    members: [{ name: "Alice", role: "member" as const, dateOfBirth: ISO, retirementYear: 2050 }],
    subcategories: [
      { tier: "income" as const, name: "Salary", sortOrder: 0, isLocked: false, isDefault: true },
      { tier: "committed" as const, name: "Rent", sortOrder: 0, isLocked: false, isDefault: true },
      {
        tier: "discretionary" as const,
        name: "Fun",
        sortOrder: 0,
        isLocked: false,
        isDefault: true,
      },
    ],
    incomeSources: [
      {
        subcategoryName: "Salary",
        name: "Day job",
        frequency: "monthly" as const,
        incomeType: "salary" as const,
        dueDate: new Date("2026-01-25"),
        ownerName: "Alice",
        sortOrder: 0,
        lastReviewedAt: ISO,
        notes: "primary",
        periods: [{ startDate: "2026-01-01", endDate: null, amount: 3000 }],
      },
    ],
    committedItems: [
      {
        subcategoryName: "Rent",
        name: "Flat",
        spendType: "monthly" as const,
        notes: null,
        ownerName: "Alice",
        dueDate: new Date("2026-01-01"),
        sortOrder: 0,
        lastReviewedAt: ISO,
        periods: [{ startDate: "2026-01-01", endDate: null, amount: 1200 }],
      },
    ],
    discretionaryItems: [
      {
        subcategoryName: "Fun",
        name: "Hobbies",
        spendType: "monthly" as const,
        notes: null,
        ownerName: null,
        dueDate: null,
        sortOrder: 0,
        lastReviewedAt: ISO,
        periods: [{ startDate: "2026-01-01", endDate: "2026-12-31", amount: 100 }],
      },
    ],
    itemAmountPeriods: [],
    // Older exports carry a waterfallHistory section; import ignores it.
    waterfallHistory: [
      { itemType: "income_source" as const, itemName: "Day job", value: 3000, recordedAt: ISO },
      { itemType: "committed_item" as const, itemName: "Flat", value: 1200, recordedAt: ISO },
    ],
    assets: [
      {
        name: "House",
        type: "Property" as const,
        ownerName: "Alice",
        growthRatePct: 3,
        lastReviewedAt: ISO,
        balances: [{ value: 500000, date: "2026-01-01", note: "valuation" }],
      },
    ],
    accounts: [
      {
        name: "ISA",
        type: "StocksAndShares" as const,
        ownerName: "Alice",
        growthRatePct: 5,
        isCashflowLinked: true,
        isISA: true,
        isaYearContribution: 5000,
        lastReviewedAt: ISO,
        balances: [{ value: 20000, date: "2026-01-01", note: null }],
      },
    ],
    purchaseItems: [
      {
        yearAdded: 2026,
        name: "New roof",
        estimatedCost: 8000,
        priority: "high" as const,
        scheduledThisYear: true,
        fundingSources: ["savings"],
        status: "not_started" as const,
        reason: null,
        comment: null,
      },
    ],
    plannerYearBudgets: [{ year: 2026, purchaseBudget: 10000, giftBudget: 2000 }],
    gifts: {
      settings: { mode: "synced" as const, syncedDiscretionaryItemId: null },
      people: [{ name: "Mum", notes: null, sortOrder: 0, isHouseholdMember: false }],
      events: [
        {
          name: "Christmas",
          dateType: "shared" as const,
          dateMonth: 12,
          dateDay: 25,
          isLocked: false,
          sortOrder: 0,
        },
      ],
      allocations: [
        {
          personName: "Mum",
          eventName: "Christmas",
          year: 2026,
          planned: 100,
          spent: null,
          status: "planned" as const,
          notes: null,
          dateMonth: null,
          dateDay: null,
        },
      ],
    },
  };
}

/** Wire up create/upsert mocks so id lookups resolve by name. */
function wireCreateMocks() {
  prismaMock.user.findUnique.mockResolvedValue({ name: "Owner" } as any);
  prismaMock.household.create.mockResolvedValue({
    id: "hh-new",
    name: "Imported Household",
  } as any);
  prismaMock.household.update.mockResolvedValue({ id: "hh-existing" } as any);
  prismaMock.member.findMany.mockResolvedValue([
    { id: "mem-Owner", name: "Owner" },
    { id: "mem-Alice", name: "Alice" },
  ] as any);
  prismaMock.householdSettings.upsert.mockResolvedValue({} as any);
  prismaMock.giftPlannerSettings.upsert.mockResolvedValue({} as any);
  prismaMock.auditLog.create.mockResolvedValue({} as any);
}

beforeEach(() => resetPrismaMocks());

/** The rows of the single batch write a createMany mock received. */
function batch(fn: { mock: { calls: unknown[][] } }): Array<Record<string, unknown>> {
  expect(fn.mock.calls).toHaveLength(1);
  return (fn.mock.calls[0]![0] as { data: Array<Record<string, unknown>> }).data;
}

describe("importService.importHousehold — full create_new restore", () => {
  it("restores every section and writes an audit row when ctx is supplied", async () => {
    wireCreateMocks();
    const ctx = { actorId: "u1", actorName: "Owner", ipAddress: "127.0.0.1", userAgent: "test" };

    const result = await importService.importHousehold(
      "ignored",
      "u1",
      fullExport(),
      "create_new",
      ctx as any
    );

    expect(result).toEqual({ householdId: "hh-new" });

    // Member with owner name is skipped; Alice imported with DOB + retirement year.
    expect(prismaMock.member.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ name: "Alice", retirementYear: 2050 })],
    });
    // Owner reference resolved to a memberId on the income source.
    expect(batch(prismaMock.incomeSource.createMany)).toEqual([
      expect.objectContaining({ memberId: "mem-Alice" }),
    ]);
    // Balances written for both asset and account, each pointing at its parent.
    const [asset] = batch(prismaMock.asset.createMany);
    const [account] = batch(prismaMock.account.createMany);
    expect(batch(prismaMock.assetBalance.createMany)).toEqual([
      expect.objectContaining({ assetId: asset!.id }),
    ]);
    expect(batch(prismaMock.accountBalance.createMany)).toEqual([
      expect.objectContaining({ accountId: account!.id }),
    ]);
    // Gift graph imported, the allocation pointing at the new person and event.
    const [person] = batch(prismaMock.giftPerson.createMany);
    const [event] = batch(prismaMock.giftEvent.createMany);
    expect(batch(prismaMock.giftAllocation.createMany)).toEqual([
      expect.objectContaining({ giftPersonId: person!.id, giftEventId: event!.id }),
    ]);
    // Every table is one batch write.
    for (const model of [
      prismaMock.subcategory,
      prismaMock.incomeSource,
      prismaMock.committedItem,
      prismaMock.discretionaryItem,
      prismaMock.itemAmountPeriod,
      prismaMock.asset,
      prismaMock.account,
      prismaMock.giftPerson,
      prismaMock.giftEvent,
      prismaMock.giftAllocation,
    ]) {
      expect(model.create).not.toHaveBeenCalled();
    }
    // Audit row written with counts.
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: expect.anything(), resource: "household" }),
      })
    );
  });

  it("writes one IMPORT_DATA audit row under the new household", async () => {
    wireCreateMocks();
    const result = await importService.importHousehold(
      "ignored",
      "u1",
      fullExport(),
      "create_new",
      TEST_CTX
    );
    const rows = (prismaMock.auditLog.create.mock.calls as any[]).map((c) => c[0].data);
    expect(rows).toEqual([
      expect.objectContaining({
        action: "IMPORT_DATA",
        householdId: result.householdId,
        resourceId: result.householdId,
        actorId: "u1",
      }),
    ]);
  });

  it("ignores the waterfallHistory section of older exports, even entries naming unknown items", async () => {
    wireCreateMocks();
    const envelope = fullExport();
    envelope.waterfallHistory = [
      { itemType: "income_source", itemName: "Ghost", value: 1, recordedAt: ISO },
    ];
    await expect(
      importService.importHousehold("ignored", "u1", envelope, "create_new", TEST_CTX)
    ).resolves.toEqual({ householdId: "hh-new" });
  });

  it("imports a version 2 file, writing its 'annual' income frequency as 'yearly'", async () => {
    wireCreateMocks();
    const envelope = fullExport();
    const v2 = {
      ...envelope,
      incomeSources: envelope.incomeSources.map((s) => ({ ...s, frequency: "annual" })),
    };
    await importService.importHousehold("ignored", "u1", v2, "create_new", TEST_CTX);
    expect(batch(prismaMock.incomeSource.createMany)).toEqual([
      expect.objectContaining({ name: "Day job", frequency: "yearly" }),
    ]);
  });

  it("imports a version 3 file as it is", async () => {
    wireCreateMocks();
    const envelope = fullExport();
    const v3 = {
      ...envelope,
      schemaVersion: 3,
      incomeSources: envelope.incomeSources.map((s) => ({ ...s, frequency: "yearly" })),
    };
    await importService.importHousehold("ignored", "u1", v3, "create_new", TEST_CTX);
    expect(batch(prismaMock.incomeSource.createMany)).toEqual([
      expect.objectContaining({ name: "Day job", frequency: "yearly" }),
    ]);
  });

  it("rejects 'annual' in a version 3 file", async () => {
    wireCreateMocks();
    const envelope = fullExport();
    const v3 = {
      ...envelope,
      schemaVersion: 3,
      incomeSources: envelope.incomeSources.map((s) => ({ ...s, frequency: "annual" })),
    };
    await expect(
      importService.importHousehold("ignored", "u1", v3, "create_new", TEST_CTX)
    ).rejects.toThrow(/incomeSources\.0\.frequency/);
    expect(prismaMock.incomeSource.createMany).not.toHaveBeenCalled();
  });

  it("throws when a gift allocation references an unknown person", async () => {
    wireCreateMocks();
    const envelope = fullExport();
    envelope.gifts.allocations = [
      {
        personName: "Nobody",
        eventName: "Christmas",
        year: 2026,
        planned: 10,
        spent: null,
        status: "planned",
        notes: null,
        dateMonth: null,
        dateDay: null,
      },
    ];
    await expect(
      importService.importHousehold("ignored", "u1", envelope, "create_new", TEST_CTX)
    ).rejects.toThrow(/unknown person/);
  });

  it("names a repeated gift person before any batch write could fail on the unique name", async () => {
    wireCreateMocks();
    const envelope = fullExport();
    envelope.gifts.people = [...envelope.gifts.people, ...envelope.gifts.people];
    await expect(
      importService.importHousehold("ignored", "u1", envelope, "create_new", TEST_CTX)
    ).rejects.toThrow("Failed to import gift person 'Mum' (index 1): duplicate");
    expect(prismaMock.giftPerson.createMany).not.toHaveBeenCalled();
  });
});

describe("importService.importHousehold — overwrite", () => {
  it("purges existing data and re-imports into the target household", async () => {
    wireCreateMocks();
    // Caller is the owner of the target household.
    prismaMock.member.findFirst.mockResolvedValue(buildMember({ role: "owner" }));
    // Existing waterfall items so the period purge branch runs.
    prismaMock.incomeSource.findMany.mockResolvedValue([{ id: "old-inc" }] as any);
    prismaMock.committedItem.findMany.mockResolvedValue([{ id: "old-com" }] as any);
    prismaMock.discretionaryItem.findMany.mockResolvedValue([] as any);

    const result = await importService.importHousehold(
      "hh-existing",
      "u1",
      fullExport(),
      "overwrite",
      TEST_CTX
    );

    expect(result).toEqual({ householdId: "hh-existing" });
    expect(prismaMock.household.update).toHaveBeenCalledWith({
      where: { id: "hh-existing" },
      data: { name: "Imported Household" },
    });
    // Purge is scoped to the target household.
    expect(prismaMock.itemAmountPeriod.deleteMany).toHaveBeenCalledWith({
      where: { householdId: "hh-existing" },
    });
    // Non-caller members purged.
    expect(prismaMock.member.deleteMany).toHaveBeenCalledWith({
      where: { householdId: "hh-existing", NOT: { userId: "u1" } },
    });
  });
});
