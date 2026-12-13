import { describe, it, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ShortfallTooltip } from "./ShortfallTooltip";

const item = (i: number, itemName: string, dueDate: string, amount: number) => ({
  itemType: "committed_item" as const,
  itemId: `c${i}`,
  itemName,
  tierKey: "committed" as const,
  dueDate,
  amount,
});

function renderTooltip(items: ReturnType<typeof item>[], balanceToday: number, lowest: number) {
  render(
    <MemoryRouter>
      <ShortfallTooltip
        showPence={false}
        items={items}
        balanceToday={balanceToday}
        lowest={{ value: lowest, date: "2026-05-08" }}
      />
    </MemoryRouter>
  );
}

describe("ShortfallTooltip", () => {
  it("renders lede, items, and grounding figures", () => {
    renderTooltip(
      [item(1, "Council Tax", "2026-05-08", 420), item(2, "Car Insurance", "2026-05-14", 540)],
      540,
      -123
    );
    expect(screen.getByText(/Some items won't be covered/)).toBeInTheDocument();
    expect(screen.getByText("Council Tax")).toBeInTheDocument();
    expect(screen.getByText("Car Insurance")).toBeInTheDocument();
    expect(screen.getByText(/Balance today/)).toBeInTheDocument();
    expect(screen.getByText(/Lowest in 30 days/)).toBeInTheDocument();
  });

  it("caps visible items at 3 and shows a Forecast → Cashflow link for overflow", () => {
    renderTooltip(
      Array.from({ length: 6 }, (_, i) => item(i, `Bill ${i}`, `2026-05-0${i + 1}`, 100)),
      0,
      -300
    );
    expect(screen.getAllByTestId("shortfall-item")).toHaveLength(3);
    const link = screen.getByRole("link", { name: /open Forecast → Cashflow/ });
    expect(link).toHaveAttribute("href", "/forecast");
    expect(screen.getByText(/\+ 3 more/)).toBeInTheDocument();
  });
});
