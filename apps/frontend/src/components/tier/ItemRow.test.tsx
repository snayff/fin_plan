import { describe, it, expect, mock } from "bun:test";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import type { ComponentProps } from "react";
import ItemRow from "./ItemRow";
import { TIERS } from "@/config/tiers";

type Props = ComponentProps<typeof ItemRow>;

const baseItem = {
  id: "item-1",
  name: "Rent",
  amount: 1200,
  spendType: "monthly" as const,
  subcategoryId: "sub-housing",
  subcategoryName: "Housing",
  notes: null,
  lastReviewedAt: new Date("2025-01-15T00:00:00Z"),
  sortOrder: 0,
};

function renderRow(item: Partial<Props["item"]> = {}, props: Partial<Props> = {}) {
  return renderWithProviders(
    <ItemRow
      item={{ ...baseItem, ...item }}
      config={TIERS.committed}
      isExpanded={false}
      onToggle={() => {}}
      now={new Date("2026-01-15T00:00:00Z")}
      {...props}
    />
  );
}

describe("ItemRow", () => {
  it("renders name, type, category and 'Household' when memberId is null", () => {
    renderRow({ memberId: null });
    expect(screen.getByText("Rent")).toBeTruthy();
    expect(screen.getByText(/Monthly/)).toBeTruthy();
    expect(screen.getByText(/Housing/)).toBeTruthy();
    expect(screen.getByText(/Household/)).toBeTruthy();
  });

  it("shows a monthly amount with /mo and /yr suffixes", () => {
    renderRow({ amount: 350 });
    expect(screen.getByText("£350/mo")).toBeTruthy();
    expect(screen.getByText("£4,200/yr")).toBeTruthy();
  });

  it("resolves member firstName from memberId", () => {
    renderRow(
      { memberId: "m1" },
      { config: TIERS.income, members: [{ id: "m1", firstName: "Alice" }] }
    );
    expect(screen.getByText(/Alice/)).toBeTruthy();
  });

  it("one-off item shows single amount without /mo suffix and no yearly", () => {
    renderRow({ spendType: "one_off", amount: 3200 });
    expect(screen.getByText("£3,200")).toBeTruthy();
    expect(screen.queryByText(/\/yr/)).toBeNull();
  });

  it("stale item shows the stale dot but no staleness age text in the collapsed row", () => {
    renderRow({ lastReviewedAt: new Date("2024-06-01T00:00:00Z") }, { stalenessMonths: 6 });
    expect(screen.getByTestId("stale-dot")).toBeTruthy();
    expect(screen.queryByTestId("stale-age")).toBeNull();
  });

  it("does not show stale dot when item is fresh", () => {
    renderRow({ lastReviewedAt: new Date("2025-12-01T00:00:00Z") }, { stalenessMonths: 6 });
    expect(screen.queryByTestId("stale-dot")).toBeNull();
  });

  it("applies selected highlight when expanded", () => {
    renderRow({}, { isExpanded: true });
    const button = screen.getByTestId("item-row-item-1");
    expect(button.className).toContain("border-l-2");
    expect(button.className).toContain("border-tier-committed");
  });

  it("calls onToggle when clicked", () => {
    const onToggle = mock(() => {});
    renderRow({}, { onToggle });
    fireEvent.click(screen.getByTestId("item-row-item-1"));
    expect(onToggle).toHaveBeenCalled();
  });
});
