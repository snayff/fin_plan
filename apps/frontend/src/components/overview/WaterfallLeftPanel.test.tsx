import { describe, it, expect, mock } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import type { WaterfallSummary } from "@finplan/shared";

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: undefined }),
}));

mock.module("@/hooks/useShortfall", () => ({
  useTierShortfall: (tierKey: string) => {
    if (tierKey === "committed") {
      return {
        isLive: true,
        daysToFirst: 12,
        count: 1,
        items: [
          {
            itemType: "committed_item" as const,
            itemId: "c1",
            itemName: "Council Tax",
            tierKey: "committed" as const,
            dueDate: "2026-05-08",
            amount: 420,
          },
        ],
        balanceToday: 540,
        lowest: { value: -123, date: "2026-05-08" },
      };
    }
    return { isLive: false, daysToFirst: null, count: 0, items: [], balanceToday: 0, lowest: null };
  },
}));

import { WaterfallLeftPanel } from "./WaterfallLeftPanel";

const sub = (id: string, name: string, monthlyTotal: number) => [
  { id, name, sortOrder: 0, monthlyTotal, oldestReviewedAt: null, itemCount: 1 },
];
const mockSummary: WaterfallSummary = {
  income: { total: 5000, byType: [], bySubcategory: [], monthly: [], nonMonthly: [], oneOff: [] },
  committed: {
    monthlyTotal: 2000,
    monthlyAvg12: 0,
    bySubcategory: sub("s1", "Housing", 1200),
    bills: [],
    nonMonthlyBills: [],
  },
  discretionary: {
    total: 1500,
    bySubcategory: sub("d1", "Entertainment", 1500),
    categories: [],
    savings: { total: 0, allocations: [] },
  },
  surplus: { amount: 1500, percentOfIncome: 30 },
};

describe("WaterfallLeftPanel", () => {
  // Committed has no stale items, so the shortfall badge must still render on its own;
  // discretionary's useTierShortfall is not live, so it gets no badge.
  it("renders a shortfall badge only in the live (committed) section", async () => {
    renderWithProviders(
      <WaterfallLeftPanel summary={mockSummary} selectedItemId={null} isSnapshot={false} />
    );
    await screen.findByText(/shortfall in/);
    expect(screen.queryAllByText(/shortfall in/).length).toBe(1);
  });
});
