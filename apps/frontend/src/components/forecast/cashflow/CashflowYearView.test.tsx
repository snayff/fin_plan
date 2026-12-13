import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: undefined }),
}));

import { CashflowYearView } from "./CashflowYearView";
import type { CashflowProjection } from "@finplan/shared";

const fixture: CashflowProjection = {
  startingBalance: 1000,
  latestKnownBalance: 4200,
  windowStart: { year: 2026, month: 4 },
  months: Array.from({ length: 12 }, (_, i) => ({
    year: 2026,
    month: ((i + 3) % 12) + 1,
    netChange: 100,
    openingBalance: 1000 + i * 100,
    closingBalance: 1100 + i * 100,
    dipBelowZero: i === 5,
    tightestPoint: { value: 0, day: 15 },
  })),
  projectedEndBalance: 2200,
  tightestDip: { value: -200, date: "2026-09-15" },
  avgMonthlySurplus: 100,
  oldestLinkedBalanceDate: "2026-04-01",
  youngestLinkedBalanceDate: "2026-04-01",
  linkedAccountCount: 1,
};

function renderView(onSelectMonth = () => {}) {
  return render(
    <CashflowYearView
      projection={fixture}
      onSelectMonth={onSelectMonth}
      onShiftWindow={() => {}}
      canShiftBack={false}
    />
  );
}
const bars = () => screen.getAllByRole("button", { name: /^[A-Z][a-z]{2} 2026/ });

describe("CashflowYearView", () => {
  it("renders four headline cards and 12 bars", () => {
    renderView();
    expect(screen.getByText(/starting balance/i)).toBeTruthy();
    expect(screen.getByText(/projected end/i)).toBeTruthy();
    expect(screen.getByText(/tightest dip/i)).toBeTruthy();
    expect(screen.getByText(/average monthly surplus/i)).toBeTruthy();
    expect(bars()).toHaveLength(12);
  });

  it("calls onSelectMonth when a bar is clicked", () => {
    const handler = mock(() => {});
    renderView(handler);
    fireEvent.click(bars()[0]!);
    expect(handler).toHaveBeenCalled();
  });

  it("renders amber tightest dip when value < 0", () => {
    renderView();
    expect(screen.getByText(/-£200/).className).toMatch(/attention/);
  });

  it("renders the headline using latestKnownBalance with an as-of sub-line", () => {
    renderView();
    // latestKnownBalance is 4200, startingBalance (window opening) is 1000.
    expect(screen.getByText(/£4,200/)).toBeTruthy();
    expect(screen.queryByText(/^£1,000$/)).toBeNull();
    expect(screen.getByText(/^as of /i)).toBeTruthy();
  });

  it("renders a today marker on the bar matching the current calendar month", () => {
    renderView();
    // Today is 2026-04-11; the fixture's first month (April 2026) should carry the marker.
    expect(screen.getAllByTestId("today-marker")).toHaveLength(1);
  });
});
