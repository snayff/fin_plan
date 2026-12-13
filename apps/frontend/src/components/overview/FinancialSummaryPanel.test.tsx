import { describe, it, expect, mock } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import type { WaterfallSummary } from "@finplan/shared";

let summaryLoading = false;
mock.module("@/hooks/useWaterfall", () => ({
  useFinancialSummary: () => ({
    data: summaryLoading
      ? undefined
      : {
          current: {
            netWorth: 50000,
            income: 5000,
            committed: 2000,
            discretionary: 1500,
            surplus: 1500,
          },
          sparklines: { netWorth: [], income: [], committed: [], discretionary: [], surplus: [] },
        },
    isLoading: summaryLoading,
    isError: false,
    refetch: () => {},
  }),
}));

import { FinancialSummaryPanel } from "./FinancialSummaryPanel";

const now = new Date().toISOString();
const stamps = { lastReviewedAt: now, createdAt: now, updatedAt: now };
const sub = (id: string, name: string, sortOrder: number, monthlyTotal: number) => ({
  id,
  name,
  sortOrder,
  monthlyTotal,
  oldestReviewedAt: null,
  itemCount: 1,
});

const mockSummary: WaterfallSummary = {
  income: { total: 5000, byType: [], bySubcategory: [], monthly: [], nonMonthly: [], oneOff: [] },
  committed: {
    monthlyTotal: 2000,
    monthlyAvg12: 2000,
    bySubcategory: [sub("s1", "Housing", 0, 1200), sub("s2", "Transport", 1, 800)],
    bills: [
      {
        ...stamps,
        id: "b1",
        householdId: "h1",
        name: "Mortgage",
        amount: 1200,
        memberId: null,
        sortOrder: 0,
        subcategoryId: "s1",
        spendType: "monthly",
        notes: null,
        dueDate: now,
        lifecycleState: "active",
      },
    ],
    nonMonthlyBills: [],
  },
  discretionary: {
    total: 1500,
    bySubcategory: [sub("d1", "Entertainment", 0, 1500)],
    categories: [
      {
        ...stamps,
        id: "c1",
        householdId: "h1",
        name: "Dining Out",
        monthlyBudget: 1500,
        amount: 1500,
        memberId: null,
        spendType: "monthly",
        notes: null,
        dueDate: null,
        isPlannerOwned: false,
        linkedAccountId: null,
        lifecycleState: "active",
        sortOrder: 0,
        subcategoryId: "d1",
      },
    ],
    savings: { total: 0, allocations: [] },
  },
  surplus: { amount: 1500, percentOfIncome: 30 },
};

describe("FinancialSummaryPanel", () => {
  it("renders the Sankey, both doughnuts and the four sparkline tier cards", () => {
    summaryLoading = false;
    renderWithProviders(<FinancialSummaryPanel waterfallSummary={mockSummary} />);
    expect(screen.getByLabelText("Waterfall flow diagram")).toBeTruthy();
    // Doughnut legend entries from subcategories.
    expect(screen.getByText("Housing")).toBeTruthy();
    expect(screen.getByText("Entertainment")).toBeTruthy();
    // Committed centre includes the non-monthly average: 2000 + monthlyAvg12 2000.
    expect(screen.getByText("£4,000")).toBeTruthy();
    for (const tier of ["INCOME", "COMMITTED", "DISCRETIONARY", "SURPLUS"]) {
      expect(screen.getByText(tier)).toBeTruthy();
    }
  });

  it("renders a loading skeleton when data is not available", () => {
    summaryLoading = true;
    renderWithProviders(<FinancialSummaryPanel waterfallSummary={undefined} />);
    expect(screen.getByRole("status")).toBeTruthy();
  });
});
