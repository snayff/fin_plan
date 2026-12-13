import { describe, it, expect } from "bun:test";
import { renderWithProviders } from "@/test/helpers/render";
import { screen } from "@testing-library/react";
import { AccountAccumulationChart } from "./AccountAccumulationChart";
import type { AccountBalancePoint } from "@finplan/shared";
import type { ComponentProps } from "react";

const mockData: AccountBalancePoint[] = [
  { year: 2026, balance: 10000 },
  { year: 2027, balance: 11600 },
  { year: 2028, balance: 13264 },
];

const accent = { stroke: "#6366f1", gradId: "savingsGradTest" };

function renderChart(props: Partial<ComponentProps<typeof AccountAccumulationChart>> = {}) {
  return renderWithProviders(
    <AccountAccumulationChart
      label="Savings Accumulation"
      data={mockData}
      accent={accent}
      emptyMessage="Add a savings account to see your projection"
      {...props}
    />,
    { initialEntries: ["/forecast"] }
  );
}

describe("AccountAccumulationChart", () => {
  it("renders the supplied label and a stat row with Today and Projected labels", () => {
    renderChart();
    expect(screen.getByText(/savings accumulation/i)).toBeTruthy();
    expect(screen.getByText(/today/i)).toBeTruthy();
    expect(screen.getByText(/projected \(2028\)/i)).toBeTruthy();
  });

  it.each([
    [100, true],
    [undefined, false],
  ])("with monthlyContributions %p, shows the /mo badge: %p", (monthlyContributions, shown) => {
    renderChart({ monthlyContributions });
    expect(screen.queryByText(/\/mo/i) !== null).toBe(shown);
  });

  it.each([
    ["all balances are zero and no contributions", [0, 0], undefined, true],
    ["balances start at zero but contributions exist", [0, 1200], 100, false],
    ["there are fewer than 2 data points", [5000], undefined, true],
  ])("when %s, shows the empty message: %p", (_label, balances, monthlyContributions, empty) => {
    const data = balances.map((balance, i) => ({ year: 2026 + i, balance }));
    renderChart({ data, monthlyContributions });
    expect(screen.queryByText(/add a savings account/i) !== null).toBe(empty);
  });
});
