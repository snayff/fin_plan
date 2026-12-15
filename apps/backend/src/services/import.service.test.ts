import { describe, it, expect, mock, beforeEach } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";
import { buildMember } from "../test/fixtures";

mock.module("../config/database", () => ({ prisma: prismaMock }));

import { importService } from "./import.service";
import { AuthorizationError, ConflictError, NotFoundError, ValidationError } from "../utils/errors";

// Validation, error paths and batch-write behaviour. The round trip against
// real data is in export-import.db.test.ts.

const CTX = { householdId: "household-1", actorId: "u1", actorName: "Jane Smith" };
const ISO = "2026-01-01T00:00:00.000Z";
const period = { startDate: "2026-01-01", endDate: null, amount: 100 };
const item = {
  notes: null,
  ownerName: null,
  dueDate: ISO,
  sortOrder: 0,
  lastReviewedAt: ISO,
  periods: [period],
};

/** An export with one row in every section. */
function envelope() {
  return {
    schemaVersion: 3,
    exportedAt: ISO,
    household: { name: "Imported Household" },
    settings: {},
    members: [
      { name: "John Smith", role: "member" as const, dateOfBirth: null, retirementYear: null },
    ],
    subcategories: (["income", "committed", "discretionary"] as const).map((tier) => ({
      tier,
      name: "Main",
      sortOrder: 0,
      isLocked: false,
      isDefault: true,
    })),
    incomeSources: [
      {
        ...item,
        subcategoryName: "Main",
        name: "Day job",
        frequency: "monthly",
        incomeType: "salary" as const,
      },
    ],
    committedItems: [
      { ...item, subcategoryName: "Main", name: "Rent", spendType: "monthly" as const },
    ],
    discretionaryItems: [
      { ...item, subcategoryName: "Main", name: "Fun", spendType: "monthly" as const },
    ],
    itemAmountPeriods: [],
    assets: [
      {
        name: "House",
        type: "Property" as const,
        ownerName: null,
        growthRatePct: null,
        lastReviewedAt: null,
        balances: [{ value: 1, date: "2026-01-01", note: null }],
      },
    ],
    accounts: [
      {
        name: "ISA",
        type: "Savings" as const,
        ownerName: null,
        growthRatePct: null,
        lastReviewedAt: null,
        balances: [{ value: 1, date: "2026-01-01", note: null }],
      },
    ],
    plannerYearBudgets: [{ year: 2026, giftBudget: 100 }],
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
          planned: 10,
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
type Envelope = ReturnType<typeof envelope>;

const importNew = (data: unknown) =>
  importService.importHousehold("ignored", "u1", data, "create_new", CTX);

beforeEach(() => {
  resetPrismaMocks();
  prismaMock.user.findUnique.mockResolvedValue({ name: "Jane Smith" });
  prismaMock.household.create.mockResolvedValue({ id: "hh-new" });
  prismaMock.member.findMany.mockResolvedValue([]);
  prismaMock.auditLog.create.mockResolvedValue({});
});

describe("importService.validateImportData", () => {
  it.each<[string, unknown, boolean, RegExp | null]>([
    ["a version 3 export", envelope(), true, null],
    ["a version 2 export", { ...envelope(), schemaVersion: 2 }, true, null],
    ["garbage", { foo: "bar" }, false, null],
    ["a version 1 export", { ...envelope(), schemaVersion: 1 }, false, null],
    ["a future schema version", { ...envelope(), schemaVersion: 4 }, false, /schema version/i],
    [
      "repeated member names",
      { ...envelope(), members: [{ name: "Alex" }, { name: "Alex" }] },
      false,
      /Duplicate member names/i,
    ],
  ])("%s → valid: %p", (_label, data, valid, error) => {
    const result = importService.validateImportData(data);
    expect(result.valid).toBe(valid);
    if (error) expect(result.errors?.join(" ")).toMatch(error);
  });
});

describe("importService.importHousehold", () => {
  it.each<[string, () => void, string, unknown, new (message: string) => Error]>([
    ["invalid data", () => {}, "create_new", { not: "valid" }, ValidationError],
    [
      "a future schema version",
      () => {},
      "create_new",
      { ...envelope(), schemaVersion: 4 },
      ValidationError,
    ],
    [
      "an overwrite by a non-owner",
      () => prismaMock.member.findFirst.mockResolvedValue(buildMember({ role: "member" })),
      "overwrite",
      envelope(),
      AuthorizationError,
    ],
    [
      "an overwrite by a non-member, masked as not found",
      () => prismaMock.member.findFirst.mockResolvedValue(null),
      "overwrite",
      envelope(),
      NotFoundError,
    ],
    [
      "an unknown caller",
      () => prismaMock.user.findUnique.mockResolvedValue(null),
      "create_new",
      envelope(),
      ValidationError,
    ],
  ])("rejects %s", async (_label, arrange, mode, data, error) => {
    arrange();
    await expect(
      importService.importHousehold("h1", "u1", data, mode as "create_new" | "overwrite", CTX)
    ).rejects.toThrow(error);
    expect(prismaMock.household.create).not.toHaveBeenCalled();
  });

  it("writes each table in one batch, never a row at a time", async () => {
    await expect(importNew(envelope())).resolves.toEqual({ householdId: "hh-new" });
    for (const model of [
      prismaMock.member,
      prismaMock.subcategory,
      prismaMock.incomeSource,
      prismaMock.committedItem,
      prismaMock.discretionaryItem,
      prismaMock.itemAmountPeriod,
      prismaMock.asset,
      prismaMock.assetBalance,
      prismaMock.account,
      prismaMock.accountBalance,
      prismaMock.plannerYearBudget,
      prismaMock.giftPerson,
      prismaMock.giftEvent,
      prismaMock.giftAllocation,
    ]) {
      expect(model.createMany).toHaveBeenCalledTimes(1);
    }
    // Only the caller's own owner member is a single-row create.
    expect(prismaMock.member.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.itemAmountPeriod.createMany.mock.calls[0]![0]!.data).toHaveLength(3);
  });

  it.each<[string, (e: Envelope) => unknown, string | RegExp]>([
    [
      "an item in an unknown subcategory",
      (e) => ({ ...e, subcategories: [] }),
      "Failed to import income source 'Day job' (index 0): Unknown subcategory: income:Main",
    ],
    [
      "an allocation for an unknown person",
      (e) => ({
        ...e,
        gifts: { ...e.gifts, allocations: [{ ...e.gifts.allocations[0]!, personName: "Nobody" }] },
      }),
      /unknown person 'Nobody'/,
    ],
    [
      "an allocation for an unknown event",
      (e) => ({
        ...e,
        gifts: { ...e.gifts, allocations: [{ ...e.gifts.allocations[0]!, eventName: "Nothing" }] },
      }),
      /unknown event 'Nothing'/,
    ],
    [
      "a repeated gift person, before a batch write could fail on the unique name",
      (e) => ({ ...e, gifts: { ...e.gifts, people: [...e.gifts.people, ...e.gifts.people] } }),
      "Failed to import gift person 'Mum' (index 1): duplicate",
    ],
    [
      "the 'annual' income frequency in a version 3 file",
      (e) => ({ ...e, incomeSources: e.incomeSources.map((s) => ({ ...s, frequency: "annual" })) }),
      /incomeSources\.0\.frequency/,
    ],
  ])("names the row at fault: %s", async (_label, mutate, message) => {
    await expect(importNew(mutate(envelope()))).rejects.toThrow(message);
    expect(prismaMock.giftAllocation.createMany).not.toHaveBeenCalled();
  });

  it.each<[string, () => void, new (message: string) => Error, string | null]>([
    [
      "the owner member's name taken",
      () => prismaMock.member.create.mockRejectedValue({ code: "P2002" }),
      ConflictError,
      null,
    ],
    [
      "an imported member's name taken",
      () => prismaMock.member.createMany.mockRejectedValue({ code: "P2002" }),
      ConflictError,
      null,
    ],
    [
      "any other owner member failure",
      () => prismaMock.member.create.mockRejectedValue(new Error("boom")),
      Error,
      "boom",
    ],
    [
      "any other member failure",
      () => prismaMock.member.createMany.mockRejectedValue(new Error("boom")),
      Error,
      "boom",
    ],
    [
      "a batch write failure",
      () => prismaMock.subcategory.createMany.mockRejectedValue(new Error("boom")),
      ValidationError,
      "Failed to import subcategories: boom",
    ],
  ])("maps %s", async (_label, arrange, error, message) => {
    arrange();
    const err = await importNew(envelope()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(error);
    if (message) expect((err as Error).message).toBe(message);
  });
});
