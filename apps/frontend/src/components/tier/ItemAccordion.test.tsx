import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import ItemAccordion from "./ItemAccordion";
import { TIERS } from "@/config/tiers";
import type { ComponentProps } from "react";

type AccordionItem = ComponentProps<typeof ItemAccordion>["item"];

const freshItem: AccordionItem = {
  id: "item-1",
  name: "Rent",
  amount: 1200,
  spendType: "monthly" as const,
  subcategoryId: "sub-housing",
  subcategoryName: "Housing",
  notes: "Fixed rate until 2027",
  lastReviewedAt: new Date("2026-01-01T00:00:00Z"),
  sortOrder: 0,
};

const staleItem: AccordionItem = {
  ...freshItem,
  lastReviewedAt: new Date("2024-01-01T00:00:00Z"),
};

function renderAccordion(item = freshItem, onEdit = () => {}) {
  return render(
    <ItemAccordion
      item={item}
      config={TIERS.committed}
      onEdit={onEdit}
      now={new Date("2026-01-15T00:00:00Z")}
      stalenessMonths={6}
    />
  );
}

describe("ItemAccordion", () => {
  it("fresh item: Notes header and text, no Last Reviewed, tier left border", () => {
    const { container } = renderAccordion();
    expect(screen.getByText("Notes")).toBeTruthy();
    expect(screen.getByText("Fixed rate until 2027")).toBeTruthy();
    expect(screen.queryByText(/last reviewed/i)).toBeNull();
    expect((container.firstChild as HTMLElement).className).toContain("border-l-2");
  });

  it("shows 'No notes' when notes is null", () => {
    renderAccordion({ ...freshItem, notes: null });
    expect(screen.getByText(/no notes/i)).toBeTruthy();
  });

  it("stale item: Last Reviewed date and relative age, but no Still correct button", () => {
    renderAccordion(staleItem);
    expect(screen.getByText(/last reviewed/i)).toBeTruthy();
    expect(screen.getByText(/jan 2024/i)).toBeTruthy();
    expect(screen.getByText(/24 months ago/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /still correct/i })).toBeNull();
  });

  it("calls onEdit when Edit is clicked", () => {
    const onEdit = mock(() => {});
    renderAccordion(freshItem, onEdit);
    fireEvent.click(screen.getByRole("button", { name: /edit/i }));
    expect(onEdit).toHaveBeenCalled();
  });
});
