import { describe, it, expect, beforeEach, mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));

const { waterfallService } = await import("./waterfall.service.js");

// Summary arithmetic and the failure paths only a mock can reach. Item CRUD,
// periods, ownership and account links run against the real database in
// waterfall.service.db.test.ts.

type ItemType = "income_source" | "committed_item" | "discretionary_item";

function period(itemType: ItemType, itemId: string, amount: number, extra: object = {}) {
  return {
    id: `p-${itemId}`,
    itemType,
    itemId,
    startDate: new Date("2020-01-01"),
    endDate: null,
    amount,
    createdAt: new Date(),
    ...extra,
  };
}

const item = (id: string, extra: object = {}) => ({
  id,
  householdId: "hh-1",
  name: id,
  sortOrder: 0,
  subcategoryId: null,
  memberId: null,
  notes: null,
  dueDate: new Date("2026-03-15"),
  lastReviewedAt: new Date("2026-01-01"),
  ...extra,
});
const income = (id: string, frequency: string, incomeType = "other") =>
  item(id, { frequency, incomeType, endedAt: null });
const spend = (id: string, spendType: string, extra: object = {}) =>
  item(id, { spendType, ...extra });

/** Mock one household's waterfall: items per tier, subcategories, and amounts by item id. */
function household(opts: {
  income?: object[];
  committed?: object[];
  discretionary?: object[];
  subcategories?: object[];
  amounts?: Array<[ItemType, string, number]>;
}) {
  prismaMock.incomeSource.findMany.mockResolvedValue((opts.income ?? []) as any);
  prismaMock.committedItem.findMany.mockResolvedValue((opts.committed ?? []) as any);
  prismaMock.discretionaryItem.findMany.mockResolvedValue((opts.discretionary ?? []) as any);
  prismaMock.subcategory.findMany.mockResolvedValue((opts.subcategories ?? []) as any);
  prismaMock.itemAmountPeriod.findMany.mockResolvedValue(
    (opts.amounts ?? []).map(([type, id, amount]) => period(type, id, amount)) as any
  );
  return waterfallService.getWaterfallSummary("hh-1");
}

beforeEach(() => {
  resetPrismaMocks();
  prismaMock.auditLog.create.mockResolvedValue({} as any);
});

describe("getWaterfallSummary — income", () => {
  it("counts monthly at face value, yearly at /12 and weekly at ×52/12, and leaves one_off out", async () => {
    const summary = await household({
      income: [
        income("s1", "monthly", "salary"),
        income("s2", "yearly", "dividends"),
        income("s3", "one_off"),
      ],
      amounts: [
        ["income_source", "s1", 3000],
        ["income_source", "s2", 24000],
        ["income_source", "s3", 5000],
      ],
    });
    expect(summary.income.total).toBe(5000);
    expect(summary.income.oneOff).toHaveLength(1);
    expect(summary.income.byType).toEqual([
      expect.objectContaining({ type: "salary", label: "Salary", monthlyTotal: 3000 }),
      expect.objectContaining({ type: "dividends", monthlyTotal: 2000 }),
    ]);
    expect(summary.income.byType[0]!.sources).toHaveLength(1);
  });

  it("puts weekly income in the monthly bucket at its monthly equivalent", async () => {
    const summary = await household({
      income: [income("sw1", "weekly", "freelance")],
      amounts: [["income_source", "sw1", 520]],
    });
    expect(summary.income.total).toBe(2253.33); // 520 × 52 / 12
    expect(summary.income.monthly.map((s) => s.frequency)).toEqual(["weekly"]);
    expect(summary.income.nonMonthly).toHaveLength(0);
    expect(summary.income.byType[0]!.label).toBe("Freelance");
  });
});

describe("getWaterfallSummary — committed and discretionary", () => {
  it("splits committed into bills and non-monthly bills, averaging yearly /12 and quarterly /3", async () => {
    const summary = await household({
      committed: [
        spend("Rent", "monthly"),
        spend("Internet", "monthly"),
        spend("Insurance", "yearly"),
        spend("Service", "quarterly"),
      ],
      amounts: [
        ["committed_item", "Rent", 1200],
        ["committed_item", "Internet", 50],
        ["committed_item", "Insurance", 600],
        ["committed_item", "Service", 300],
      ],
    });
    expect(summary.committed.monthlyTotal).toBe(1250);
    expect(summary.committed.monthlyAvg12).toBe(150); // 600/12 + 300/3
    expect(summary.committed.bills.map((b) => b.name)).toEqual(["Rent", "Internet"]);
    expect(summary.committed.nonMonthlyBills.map((b) => b.name)).toEqual(["Insurance", "Service"]);
  });

  it("splits discretionary items into categories and Savings allocations", async () => {
    const summary = await household({
      discretionary: [
        spend("Groceries", "monthly", { subcategoryId: "sub-food" }),
        spend("Emergency Fund", "monthly", { subcategoryId: "sub-savings" }),
      ],
      subcategories: [
        { id: "sub-food", name: "Food", tier: "discretionary", sortOrder: 0 },
        { id: "sub-savings", name: "Savings", tier: "discretionary", sortOrder: 1 },
      ],
      amounts: [
        ["discretionary_item", "Groceries", 500],
        ["discretionary_item", "Emergency Fund", 200],
      ],
    });
    expect(summary.discretionary.categories.map((c) => c.name)).toEqual(["Groceries"]);
    expect(summary.discretionary.savings.allocations.map((a) => a.name)).toEqual([
      "Emergency Fund",
    ]);
    expect(summary.discretionary.total).toBe(700);
  });
});

describe("getWaterfallSummary — surplus", () => {
  it("subtracts committed (monthly + averaged) and discretionary from income", async () => {
    const summary = await household({
      income: [income("s1", "monthly")],
      committed: [spend("Rent", "monthly"), spend("Car tax", "yearly")],
      discretionary: [spend("Groceries", "monthly"), spend("Emergency fund", "monthly")],
      amounts: [
        ["income_source", "s1", 4000],
        ["committed_item", "Rent", 1200],
        ["committed_item", "Car tax", 1200],
        ["discretionary_item", "Groceries", 500],
        ["discretionary_item", "Emergency fund", 200],
      ],
    });
    // 4000 − (1200 + 1200/12) − 700 = 2000
    expect(summary.surplus).toMatchObject({ amount: 2000, percentOfIncome: 50 });
  });

  it("is zero, with percentOfIncome 0, for an empty household", async () => {
    const summary = await household({});
    expect(summary.income.total).toBe(0);
    expect(summary.surplus).toMatchObject({ amount: 0, percentOfIncome: 0 });
  });

  it("computes the dualIncomeHousehold fixture", async () => {
    const { dualIncomeHousehold: f } = await import("../test/fixtures/scenarios.js");
    const summary = await household({
      income: f.incomeSources,
      committed: f.committedItems,
      discretionary: f.discretionaryItems,
      amounts: [
        ["income_source", "inc-alice", 3500],
        ["income_source", "inc-bob", 2800],
        ["committed_item", "bill-rent", 1200],
        ["committed_item", "bill-internet", 45],
        ["committed_item", "yearly-insurance", 600],
        ["discretionary_item", "disc-groceries", 500],
        ["discretionary_item", "disc-dining", 150],
        ["discretionary_item", "sav-emergency", 200],
      ],
    });
    expect(summary.income.total).toBe(6300);
    expect(summary.surplus.amount).toBe(4155); // 6300 − 1245 − 50 − 850
  });
});

describe("getWaterfallSummary — rounding", () => {
  it.each([
    // 1000/12 = 83.333… → 83.33
    ["income and surplus", { income: 1000, bills: 0 }, { total: 83.33, surplus: 83.33, pct: 100 }],
    // 3000 − (1000 + 1000/12) = 1916.67 → 63.89%
    [
      "surplus percentage",
      { income: 36000, bills: 1000 },
      { total: 3000, surplus: 1916.67, pct: 63.89 },
    ],
  ])("rounds %s to 2dp", async (_label, input, want) => {
    const summary = await household({
      income: [income("s1", "yearly")],
      committed: input.bills ? [spend("b1", "monthly"), spend("y1", "yearly")] : [],
      amounts: [
        ["income_source", "s1", input.income],
        ...(input.bills
          ? ([
              ["committed_item", "b1", input.bills],
              ["committed_item", "y1", input.bills],
            ] as Array<[ItemType, string, number]>)
          : []),
      ],
    });
    expect(summary.income.total).toBe(want.total);
    expect(summary.surplus.amount).toBe(want.surplus);
    expect(summary.surplus.percentOfIncome).toBe(want.pct);
  });

  // #120: a total is the unrounded sum rounded once, and its parts are
  // allocated by largest remainder so they add up to it.
  it("rounds discretionary totals once and allocates the parts to add up (#120)", async () => {
    const third = 100 / 3;
    const summary = await household({
      discretionary: ["A", "B", "C"].map((id, i) =>
        spend(id, "monthly", { subcategoryId: "sub-food", sortOrder: i })
      ),
      subcategories: [{ id: "sub-food", name: "Food", tier: "discretionary", sortOrder: 0 }],
      amounts: [
        ["discretionary_item", "A", third],
        ["discretionary_item", "B", third],
        ["discretionary_item", "C", third],
      ],
    });
    expect(summary.discretionary.categories.map((c) => c.monthlyBudget)).toEqual([
      33.34, 33.33, 33.33,
    ]);
    expect(summary.discretionary.total).toBe(100);
    expect(summary.discretionary.bySubcategory.find((s) => s.name === "Food")!.monthlyTotal).toBe(
      100
    );
  });

  it("three £10 weekly bills total £130.00, not £129.99, across subcategories (#120)", async () => {
    const summary = await household({
      committed: [0, 1, 2].map((i) =>
        spend(`c${i}`, "weekly", { subcategoryId: `sub-${i}`, sortOrder: i })
      ),
      subcategories: [0, 1, 2].map((i) => ({
        id: `sub-${i}`,
        name: `Sub ${i}`,
        tier: "committed",
        sortOrder: i,
      })),
      amounts: [0, 1, 2].map((i) => ["committed_item", `c${i}`, 10] as [ItemType, string, number]),
    });
    expect(summary.committed.monthlyTotal).toBe(130);
    expect(summary.surplus.amount).toBe(-130);
    expect(summary.committed.bySubcategory.map((s) => s.monthlyTotal)).toEqual([
      43.34, 43.33, 43.33,
    ]);
  });

  it("leaves future and expired items out of subcategory totals, so the parts add up", async () => {
    prismaMock.incomeSource.findMany.mockResolvedValue([]);
    prismaMock.discretionaryItem.findMany.mockResolvedValue([]);
    prismaMock.committedItem.findMany.mockResolvedValue([
      spend("now-a", "monthly", { subcategoryId: "sub-a" }),
      spend("now-b", "monthly", { subcategoryId: "sub-b" }),
      spend("future", "monthly", { subcategoryId: "sub-a" }),
      spend("expired", "monthly", { subcategoryId: "sub-b" }),
    ] as any);
    prismaMock.subcategory.findMany.mockResolvedValue([
      { id: "sub-a", name: "A", tier: "committed", sortOrder: 0 },
      { id: "sub-b", name: "B", tier: "committed", sortOrder: 1 },
    ] as any);
    prismaMock.itemAmountPeriod.findMany.mockResolvedValue([
      period("committed_item", "now-a", 100 / 3),
      period("committed_item", "now-b", 100 / 3),
      period("committed_item", "future", 500, { startDate: new Date("2999-01-01") }),
      period("committed_item", "expired", 700, {
        startDate: new Date("2000-01-01"),
        endDate: new Date("2001-01-01"),
      }),
    ] as any);

    const summary = await waterfallService.getWaterfallSummary("hh-1");

    expect(summary.committed.monthlyTotal).toBe(66.67);
    expect(summary.committed.bySubcategory.map((s) => [s.monthlyTotal, s.itemCount])).toEqual([
      [33.34, 1],
      [33.33, 1],
    ]);
  });
});

describe("create rolls back the item when its opening period fails (#130)", () => {
  it("propagates the period error out of the audited transaction", async () => {
    prismaMock.subcategory.findFirst.mockResolvedValue({ id: "sub-income" } as any);
    prismaMock.incomeSource.create.mockResolvedValue({ id: "inc-new" } as any);
    prismaMock.itemAmountPeriod.findMany.mockResolvedValue([]);
    prismaMock.itemAmountPeriod.create.mockRejectedValue(new Error("period insert failed"));

    await expect(
      waterfallService.createIncome(
        "hh-1",
        {
          name: "Salary",
          amount: 1000,
          frequency: "monthly",
          dueDate: new Date("2026-01-01"),
          subcategoryId: "sub-income",
        },
        { householdId: "hh-1", actorId: "user-1", actorName: "Test" }
      )
    ).rejects.toThrow("period insert failed");
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
  });
});
