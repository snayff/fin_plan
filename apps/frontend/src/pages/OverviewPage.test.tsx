/**
 * OverviewPage — error state, happy path from a real WaterfallSummary fixture,
 * tier navigation, the item-detail "Still correct" action (userEvent), and the
 * serious/critical axe policy. ItemDetailPanel.test.tsx covers the panel itself.
 */
import { describe, it, expect, mock, beforeEach } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { renderWithProviders } from "@/test/helpers/render";
import { expectNoA11yViolations } from "@/test/helpers/axe";
import type { WaterfallSummary } from "@finplan/shared";

const REVIEWED = "2025-01-01T00:00:00.000Z";

// Minimal-but-complete summary: one resolvable income source (income-1) so the
// ?view=item:income-1 deep-link resolves into the ItemDetailPanel.
const summaryFixture: WaterfallSummary = {
  income: {
    total: 3000,
    byType: [
      {
        type: "salary",
        label: "Salary",
        monthlyTotal: 3000,
        sources: [
          {
            id: "income-1",
            householdId: "h-1",
            name: "Main Salary",
            amount: 3000,
            frequency: "monthly",
            incomeType: "salary",
            dueDate: REVIEWED,
            memberId: null,
            sortOrder: 0,
            lifecycleState: "active",
            lastReviewedAt: REVIEWED,
            createdAt: REVIEWED,
            updatedAt: REVIEWED,
            subcategoryId: "sub-salary",
            notes: null,
          },
        ],
      },
    ],
    bySubcategory: [],
    monthly: [],
    nonMonthly: [],
    oneOff: [],
  },
  committed: {
    monthlyTotal: 1200,
    monthlyAvg12: 0,
    bySubcategory: [],
    bills: [],
    nonMonthlyBills: [],
  },
  discretionary: {
    total: 500,
    bySubcategory: [],
    categories: [],
    savings: { total: 0, allocations: [] },
  },
  surplus: { amount: 1300, percentOfIncome: 43 },
};

const confirmMutate = mock((_vars: unknown, opts?: { onSuccess?: () => void }) => {
  opts?.onSuccess?.();
});
const confirmCalls: Array<{ tier: string; id: string }> = [];

const incomeRow = {
  id: "income-1",
  name: "Main Salary",
  amount: 3000,
  spendType: "monthly",
  subcategoryId: "sub-salary",
  notes: null,
  dueDate: new Date(REVIEWED),
  lastReviewedAt: new Date(REVIEWED),
  createdAt: new Date(REVIEWED),
  sortOrder: 0,
  memberId: null,
  periods: [
    { id: "p-1", startDate: new Date(REVIEWED), endDate: null, amount: 3000, dueDate: null },
  ],
};

// Flip to simulate both queries failing with no data.
let failing = false;
const query = (data: unknown) => ({
  data: failing ? undefined : data,
  isLoading: false,
  isError: failing,
  refetch: () => {},
});

mock.module("@/hooks/useWaterfall", () => ({
  useWaterfallSummary: () => query(summaryFixture),
  useFinancialSummary: () => query(undefined),
  useTierItems: () => ({
    data: [incomeRow],
    isLoading: false,
    isError: false,
    isSuccess: true,
    status: "success",
    refetch: () => {},
  }),
  useConfirmWaterfallItem: (tier: string, id: string) => ({
    mutate: (vars: unknown, opts?: { onSuccess?: () => void }) => {
      confirmCalls.push({ tier, id });
      confirmMutate(vars, opts);
    },
    isPending: false,
  }),
  useEndIncome: () => ({ mutate: () => {}, isPending: false }),
}));

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: { showPence: false } }),
  getStalenessMonths: () => 12,
}));

mock.module("@/hooks/useShortfall", () => ({
  useTierShortfall: () => ({
    items: [],
    count: 0,
    daysToFirst: null,
    balanceToday: 0,
    lowest: null,
    isLive: false,
  }),
}));

const { default: OverviewPage } = await import("./OverviewPage");

function LocationProbe() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

function renderPage(view?: string) {
  return renderWithProviders(
    <>
      <OverviewPage />
      <LocationProbe />
    </>,
    { initialEntries: [view ? `/overview?view=${view}` : "/overview"] }
  );
}

beforeEach(() => {
  failing = false;
  confirmMutate.mockClear();
  confirmCalls.length = 0;
});

describe("OverviewPage", () => {
  it("shows PanelError when the waterfallSummary query fails with no data", () => {
    failing = true;
    renderPage();
    expect(screen.getByText("Failed to load")).toBeTruthy();
    expect(screen.getByText("Overview")).toBeTruthy();
    expect(screen.getByTestId("financial-summary-panel")).toBeTruthy();
  });

  it("shows the financial summary panel by default and navigates from a tier heading", () => {
    renderPage();
    expect(screen.getByTestId("financial-summary-panel")).toBeTruthy();
    fireEvent.click(screen.getByTestId("tier-heading-income"));
    expect(screen.getByTestId("location").textContent).toBe("/income");
  });

  it("marks the deep-linked item still-correct via the 'Still correct' action", async () => {
    const user = userEvent.setup();
    renderPage("item:income-1");
    // The item-detail panel resolves from the deep-linked view param.
    await screen.findByRole("heading", { name: "Main Salary" });
    await user.click(screen.getByRole("button", { name: /still correct/i }));
    await waitFor(() => expect(confirmMutate).toHaveBeenCalledTimes(1));
    expect(confirmCalls).toEqual([{ tier: "income", id: "income-1" }]);
  });
});

describe("OverviewPage — a11y (serious/critical)", () => {
  it("has no serious/critical axe violations in the waterfall list view", async () => {
    const { container } = renderPage();
    await screen.findByText("Overview");
    await expectNoA11yViolations(container);
  });

  it("has no serious/critical axe violations in the item-detail view", async () => {
    const { container } = renderPage("item:income-1");
    await screen.findByRole("heading", { name: "Main Salary" });
    await expectNoA11yViolations(container);
  });
});
