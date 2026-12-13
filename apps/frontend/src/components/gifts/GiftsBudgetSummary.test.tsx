import { describe, it, expect, mock } from "bun:test";
import { render, screen } from "@testing-library/react";

let _showPence = false;
mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: { showPence: _showPence } }),
}));

import { GiftsBudgetSummary } from "./GiftsBudgetSummary";

const renderSummary = (o: Partial<React.ComponentProps<typeof GiftsBudgetSummary>["budget"]>) =>
  render(
    <GiftsBudgetSummary
      budget={{
        annualBudget: 1000,
        planned: 500,
        spent: 200,
        plannedOverBudgetBy: 0,
        spentOverBudgetBy: 0,
        ...o,
      }}
      readOnly={false}
    />
  );

describe("GiftsBudgetSummary", () => {
  it("renders annual budget, planned, spent figures and hides signals when under budget", () => {
    renderSummary({ planned: 750 });
    expect(screen.getByTestId("gifts-budget-annual")).toHaveTextContent("£1,000");
    expect(screen.getByTestId("gifts-budget-planned")).toHaveTextContent("£750");
    expect(screen.getByTestId("gifts-budget-spent")).toHaveTextContent("£200");
    expect(screen.queryByText(/over budget/i)).toBeNull();
  });

  it("shows pence when showPence is true (#122)", () => {
    _showPence = true;
    try {
      renderSummary({ annualBudget: 1000.5, planned: 750.25 });
      expect(screen.getByTestId("gifts-budget-annual")).toHaveTextContent("£1,000.50");
      expect(screen.getByTestId("gifts-budget-planned")).toHaveTextContent("£750.25");
    } finally {
      _showPence = false;
    }
  });

  it.each([
    [
      "planned",
      { planned: 1200, spent: 0, plannedOverBudgetBy: 200 },
      /planned more than budget by £200/i,
    ],
    ["spent", { spent: 1100, spentOverBudgetBy: 100 }, /spent more than budget by £100/i],
  ])("shows the %s-over-budget signal when over", (_label, budget, text) => {
    renderSummary(budget);
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
