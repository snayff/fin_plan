import { describe, it, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ShortfallBadge } from "./ShortfallBadge";

const items = [
  {
    itemType: "committed_item" as const,
    itemId: "c1",
    itemName: "Council Tax",
    tierKey: "committed" as const,
    dueDate: "2026-05-08",
    amount: 420,
  },
];

describe("ShortfallBadge", () => {
  it.each([
    [1, 12, "1 item"],
    [2, 3, "2 items"],
  ])("with count %i renders the countdown badge labelled '%s'", (count, days, label) => {
    render(
      <MemoryRouter>
        <ShortfallBadge
          showPence={false}
          daysToFirst={days}
          count={count}
          items={items}
          balanceToday={540}
          lowest={{ value: -123, date: "2026-05-08" }}
        />
      </MemoryRouter>
    );
    const badge = screen.getByLabelText(`Cashflow shortfall: ${label} in the next 30 days`);
    expect(badge).toHaveTextContent(`shortfall in ${days}d`);
  });
});
