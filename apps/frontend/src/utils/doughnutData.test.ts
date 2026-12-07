import { describe, it, expect } from "bun:test";
import { toMonthlyAmount } from "@finplan/shared";
import { extractDrillItems } from "./doughnutData";
import type { WaterfallSummary } from "@finplan/shared";

type Bill = WaterfallSummary["committed"]["bills"][number];
type Category = WaterfallSummary["discretionary"]["categories"][number];
type Allocation = WaterfallSummary["discretionary"]["savings"]["allocations"][number];

const T = "2026-01-01T00:00:00.000Z";

function bill(o: Pick<Bill, "id" | "name" | "amount"> & Partial<Bill>): Bill {
  return {
    householdId: "h1",
    subcategoryId: "s1",
    spendType: "monthly",
    notes: null,
    memberId: null,
    dueDate: T,
    sortOrder: 0,
    lastReviewedAt: T,
    createdAt: T,
    updatedAt: T,
    lifecycleState: "active",
    ...o,
  };
}

const discretionaryDefaults = {
  householdId: "h1",
  subcategoryId: "d1",
  spendType: "monthly" as const,
  notes: null,
  memberId: null,
  dueDate: null,
  sortOrder: 0,
  lastReviewedAt: T,
  isPlannerOwned: false,
  linkedAccountId: null,
  createdAt: T,
  updatedAt: T,
  lifecycleState: "active" as const,
};

function category(o: Pick<Category, "id" | "name" | "monthlyBudget">): Category {
  return { ...discretionaryDefaults, amount: o.monthlyBudget, ...o };
}

function allocation(o: Pick<Allocation, "id" | "name" | "monthlyAmount">): Allocation {
  return { ...discretionaryDefaults, amount: o.monthlyAmount, ...o };
}

const baseSummary: WaterfallSummary = {
  income: {
    total: 5000,
    byType: [],
    bySubcategory: [],
    monthly: [],
    nonMonthly: [],
    oneOff: [],
  },
  committed: {
    monthlyTotal: 2000,
    monthlyAvg12: 2000,
    bySubcategory: [
      {
        id: "s1",
        name: "Housing",
        sortOrder: 0,
        monthlyTotal: 1500,
        oldestReviewedAt: null,
        itemCount: 2,
      },
    ],
    bills: [bill({ id: "b1", name: "Mortgage", amount: 1200 })],
    nonMonthlyBills: [
      bill({ id: "y1", name: "Home Insurance", amount: 3600, spendType: "yearly" }),
    ],
  },
  discretionary: {
    total: 1500,
    bySubcategory: [],
    categories: [],
    savings: { total: 0, allocations: [] },
  },
  surplus: { amount: 1500, percentOfIncome: 30 },
};

describe("extractDrillItems", () => {
  it("combines committed bills and yearly bills (÷12) for committed tier", () => {
    const items = extractDrillItems("committed", baseSummary);
    expect(items).toHaveLength(2);

    const mortgage = items.find((i) => i.name === "Mortgage");
    expect(mortgage?.amount).toBe(1200);

    const insurance = items.find((i) => i.name === "Home Insurance");
    expect(insurance?.amount).toBe(300); // 3600 / 12
  });

  it("converts a weekly committed bill to its monthly equivalent", () => {
    const summary = {
      ...baseSummary,
      committed: {
        ...baseSummary.committed,
        bills: [bill({ id: "bw", name: "Cleaner", amount: 50, spendType: "weekly" })],
        nonMonthlyBills: [],
      },
    };
    const items = extractDrillItems("committed", summary);
    const cleaner = items.find((i) => i.name === "Cleaner");
    expect(cleaner?.amount).toBe(toMonthlyAmount(50, "weekly"));
    // Single segment sums to the tier total of all segments.
    const segmentTotal = items.reduce((sum, i) => sum + i.amount, 0);
    expect(segmentTotal).toBe(toMonthlyAmount(50, "weekly"));
  });

  it("combines discretionary categories and savings for discretionary tier", () => {
    const summary = {
      ...baseSummary,
      discretionary: {
        total: 1500,
        bySubcategory: [
          {
            id: "d1",
            name: "Fun",
            sortOrder: 0,
            monthlyTotal: 1000,
            oldestReviewedAt: null,
            itemCount: 1,
          },
        ],
        categories: [category({ id: "c1", name: "Dining Out", monthlyBudget: 500 })],
        savings: {
          total: 500,
          allocations: [
            allocation({ id: "sa1", name: "Emergency Fund", monthlyAmount: 500 }),
          ],
        },
      },
    };

    const items = extractDrillItems("discretionary", summary);
    expect(items).toHaveLength(2);
    expect(items.find((i) => i.name === "Dining Out")?.amount).toBe(500);
    expect(items.find((i) => i.name === "Emergency Fund")?.amount).toBe(500);
  });

  it("returns empty array when committed has no bills or yearly bills", () => {
    const summary = {
      ...baseSummary,
      committed: {
        ...baseSummary.committed,
        bills: [],
        nonMonthlyBills: [],
      },
    };
    const items = extractDrillItems("committed", summary);
    expect(items).toHaveLength(0);
  });

  it("returns empty array when discretionary has no categories or savings", () => {
    const items = extractDrillItems("discretionary", baseSummary);
    expect(items).toHaveLength(0);
  });
});
