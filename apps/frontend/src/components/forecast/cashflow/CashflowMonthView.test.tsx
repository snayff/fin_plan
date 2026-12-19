import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: undefined }),
}));

import { CashflowMonthView } from "./CashflowMonthView";
import type { CashflowMonthDetail } from "@finplan/shared";
import type { ComponentProps } from "react";

const detail: CashflowMonthDetail = {
  year: 2026,
  month: 4,
  startingBalance: 1000,
  endBalance: 1500,
  netChange: 500,
  tightestPoint: { value: 800, day: 5 },
  amortisedDailyDiscretionary: 20,
  monthlyDiscretionaryTotal: 600,
  dailyTrace: Array.from({ length: 30 }, (_, i) => ({ day: i + 1, balance: 1000 + i * 16 })),
  events: [
    {
      date: "2026-04-25",
      label: "Salary",
      amount: 3000,
      itemType: "income_source",
      runningBalanceAfter: 3000,
    },
  ],
};

// April 2026 → March 2028 inclusive: matches the runtime "today" of 2026-04-11.
const windowStart = { year: 2026, month: 4 };
const windowEnd = { year: 2028, month: 3 };

function renderView(props: Partial<ComponentProps<typeof CashflowMonthView>> = {}) {
  return render(
    <CashflowMonthView
      detail={detail}
      amberMonths={new Set()}
      windowStart={windowStart}
      windowEnd={windowEnd}
      onBack={() => {}}
      onSelectMonth={() => {}}
      {...props}
    />
  );
}

describe("CashflowMonthView", () => {
  it("renders the breadcrumb, amortisation info row and opening balance sub-line", () => {
    renderView();
    expect(screen.getByText(/cashflow/i)).toBeTruthy();
    expect(screen.getByText(/april 2026/i)).toBeTruthy();
    // This month's total, which is a part month when an item starts, ends or
    // changes mid-month (#350), so it carries no /mo rate suffix.
    expect(
      screen.getByText("Discretionary this month · spread evenly across its days")
    ).toBeTruthy();
    expect(screen.getByText("£600")).toBeTruthy();
    expect(screen.queryByText(/£600\/mo/)).toBeNull();
    expect(screen.getByText(/opening balance/i)).toBeTruthy();
    expect(screen.getByText(/1 apr 2026/i)).toBeTruthy();
  });

  it("calls onBack when breadcrumb clicked", () => {
    const onBack = mock(() => {});
    renderView({ onBack });
    fireEvent.click(screen.getByRole("button", { name: /← cashflow/i }));
    expect(onBack).toHaveBeenCalled();
  });

  it("highlights amber months in the strip", () => {
    renderView({ amberMonths: new Set([6, 9]) });
    expect(screen.getByRole("button", { name: /jun/i }).className).toMatch(/attention/);
  });

  it("disables strip months earlier than the projection window and exposes the title tooltip", () => {
    const onSelectMonth = mock(() => {});
    renderView({ onSelectMonth });
    // March is before April (windowStart), so it must be disabled.
    const mar = screen.getByRole("button", { name: /mar/i });
    expect(mar.hasAttribute("disabled")).toBe(true);
    expect(mar.getAttribute("aria-disabled")).toBe("true");
    expect(mar.getAttribute("title")).toMatch(/outside the 24-month projection window/i);
    fireEvent.click(mar);
    expect(onSelectMonth).not.toHaveBeenCalled();
  });

  it("keeps in-window strip months clickable", () => {
    const onSelectMonth = mock(() => {});
    renderView({ onSelectMonth });
    // May 2026 is well inside the April 2026 → March 2028 window.
    const may = screen.getByRole("button", { name: /may/i });
    expect(may.hasAttribute("disabled")).toBe(false);
    fireEvent.click(may);
    expect(onSelectMonth).toHaveBeenCalledWith(5);
  });
});
