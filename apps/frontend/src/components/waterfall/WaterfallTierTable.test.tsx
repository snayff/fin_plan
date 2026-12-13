import { describe, it, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { WaterfallTierTable } from "./WaterfallTierTable";
import type { TierItemRow } from "@/hooks/useWaterfall";

const item = (id: string, subcategoryId: string, overrides: Partial<TierItemRow> = {}) =>
  ({
    id,
    name: `Item ${id}`,
    amount: 10,
    spendType: "monthly",
    subcategoryId,
    notes: null,
    dueDate: null,
    memberId: null,
    lastReviewedAt: new Date(),
    createdAt: new Date(),
    sortOrder: 0,
    ...overrides,
  }) as TierItemRow;

function renderTable(props: Partial<ComponentProps<typeof WaterfallTierTable>>) {
  return render(
    <WaterfallTierTable
      tier="committed"
      subcategories={[]}
      items={[]}
      members={[]}
      showPence={false}
      total={0}
      onCreateSubcategory={() => Promise.resolve()}
      onSaveName={() => Promise.resolve()}
      onSaveAmount={() => Promise.resolve()}
      onDeleteItem={() => Promise.resolve()}
      {...props}
    />
  );
}

describe("WaterfallTierTable", () => {
  it("renders tier header with total and column headers", () => {
    renderTable({
      tier: "income",
      subcategories: [{ id: "s-1", name: "Salary", sortOrder: 0 }],
      total: 8856,
    });
    expect(screen.getByText("INCOME")).toBeInTheDocument();
    expect(screen.getByText(/£8,856/)).toBeInTheDocument();
    expect(screen.getByText("Type")).toBeInTheDocument();
    expect(screen.getByText("Assigned to")).toBeInTheDocument();
  });

  it("buckets orphaned items (unknown subcategoryId) under 'Uncategorised'", () => {
    renderTable({
      subcategories: [{ id: "s-1", name: "Housing", sortOrder: 0 }],
      items: [item("c-1", "s-1", { amount: 1450 }), item("c-2", "ghost-id")],
      total: 1460,
    });
    expect(screen.getByText(/uncategorised/i)).toBeInTheDocument();
  });

  it("renders empty-state ghosted skeleton rows when items is empty and no subcategories", () => {
    const { container } = renderTable({});
    expect(container.querySelectorAll("[data-testid='ghost-skeleton-row']").length).toBeGreaterThan(
      0
    );
  });

  it("allocates subcategory totals so they add up to the tier total", () => {
    // Three £10 weekly items are £43.333… a month each. Rounded on their own
    // the groups show £43.33 three times (£129.99) under a £130.00 tier total.
    const ns = [1, 2, 3];
    renderTable({
      subcategories: ns.map((n) => ({ id: `s-${n}`, name: `Group ${n}`, sortOrder: n })),
      items: ns.map((n) => item(`c-${n}`, `s-${n}`, { spendType: "weekly" })),
      showPence: true,
      total: 130,
    });
    const groupTotals = ns.map(
      (n) => screen.getByLabelText(`Group ${n}`).querySelector(".font-numeric")!.textContent
    );
    expect(groupTotals).toEqual(["£43.34/mo", "£43.33/mo", "£43.33/mo"]);
  });
});
