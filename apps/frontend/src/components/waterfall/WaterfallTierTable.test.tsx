import { describe, it, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { WaterfallTierTable } from "./WaterfallTierTable";
import type { TierItemRow } from "@/hooks/useWaterfall";

describe("WaterfallTierTable", () => {
  it("renders tier header with total and column headers", () => {
    render(
      <WaterfallTierTable
        tier="income"
        subcategories={[{ id: "s-1", name: "Salary", sortOrder: 0 }]}
        items={[]}
        members={[]}
        showPence={false}
        total={8856}
        onCreateSubcategory={() => Promise.resolve()}
        onSaveName={() => Promise.resolve()}
        onSaveAmount={() => Promise.resolve()}
        onDeleteItem={() => Promise.resolve()}
      />
    );
    expect(screen.getByText("INCOME")).toBeInTheDocument();
    expect(screen.getByText(/£8,856/)).toBeInTheDocument();
    expect(screen.getByText("Type")).toBeInTheDocument();
    expect(screen.getByText("Assigned to")).toBeInTheDocument();
  });

  it("buckets orphaned items (unknown subcategoryId) under 'Uncategorised'", () => {
    render(
      <WaterfallTierTable
        tier="committed"
        subcategories={[{ id: "s-1", name: "Housing", sortOrder: 0 }]}
        items={
          [
            {
              id: "c-1",
              name: "Mortgage",
              amount: 1450,
              spendType: "monthly",
              subcategoryId: "s-1",
              notes: null,
              dueDate: null,
              lastReviewedAt: new Date(),
              createdAt: new Date(),
              sortOrder: 0,
            },
            {
              id: "c-2",
              name: "Orphan",
              amount: 10,
              spendType: "monthly",
              subcategoryId: "ghost-id",
              notes: null,
              dueDate: null,
              lastReviewedAt: new Date(),
              createdAt: new Date(),
              sortOrder: 0,
            },
          ] as any
        }
        members={[]}
        showPence={false}
        total={1460}
        onCreateSubcategory={() => Promise.resolve()}
        onSaveName={() => Promise.resolve()}
        onSaveAmount={() => Promise.resolve()}
        onDeleteItem={() => Promise.resolve()}
      />
    );
    expect(screen.getByText(/uncategorised/i)).toBeInTheDocument();
  });

  it("renders empty-state ghosted skeleton rows when items is empty and no subcategories", () => {
    const { container } = render(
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
      />
    );
    expect(container.querySelectorAll("[data-testid='ghost-skeleton-row']").length).toBeGreaterThan(
      0
    );
  });

  it("allocates subcategory totals so they add up to the tier total", () => {
    // Three £10 weekly items are £43.333… a month each. Rounded on their own
    // the groups show £43.33 three times (£129.99) under a £130.00 tier total.
    const weekly = (n: number): TierItemRow => ({
      id: `c-${n}`,
      name: `Item ${n}`,
      amount: 10,
      spendType: "weekly",
      subcategoryId: `s-${n}`,
      notes: null,
      dueDate: null,
      memberId: null,
      lastReviewedAt: new Date(),
      createdAt: new Date(),
      sortOrder: 0,
    });
    render(
      <WaterfallTierTable
        tier="committed"
        subcategories={[1, 2, 3].map((n) => ({ id: `s-${n}`, name: `Group ${n}`, sortOrder: n }))}
        items={[weekly(1), weekly(2), weekly(3)]}
        members={[]}
        showPence={true}
        total={130}
        onCreateSubcategory={() => Promise.resolve()}
        onSaveName={() => Promise.resolve()}
        onSaveAmount={() => Promise.resolve()}
        onDeleteItem={() => Promise.resolve()}
      />
    );
    const groupTotals = [1, 2, 3].map(
      (n) => screen.getByLabelText(`Group ${n}`).querySelector(".font-numeric")!.textContent
    );
    expect(groupTotals).toEqual(["£43.34/mo", "£43.33/mo", "£43.33/mo"]);
  });
});
