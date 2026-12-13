import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: undefined }),
}));

import { TierDoughnut } from "./TierDoughnut";
import type { SubcategoryTotal } from "@finplan/shared";

const sub = (id: string, name: string, monthlyTotal: number, i: number): SubcategoryTotal => ({
  id,
  name,
  sortOrder: i,
  monthlyTotal,
  oldestReviewedAt: null,
  itemCount: i + 1,
});
const mockSubcategories = [
  sub("s1", "Mortgage", 1200, 0),
  sub("s2", "Insurance", 300, 1),
  sub("s3", "Utilities", 150, 2),
];

const mockItems = [
  { id: "i1", name: "Home Insurance", amount: 200, subcategoryId: "s2" },
  { id: "i2", name: "Car Insurance", amount: 100, subcategoryId: "s2" },
  { id: "i3", name: "Electric", amount: 80, subcategoryId: "s3" },
  { id: "i4", name: "Gas", amount: 40, subcategoryId: "s3" },
  { id: "i5", name: "Water", amount: 30, subcategoryId: "s3" },
];

function renderDoughnut(onSelectItem?: (id: string) => void) {
  return render(
    <TierDoughnut
      tier="committed"
      tierTotal={1650}
      subcategories={mockSubcategories}
      items={mockItems}
      onSelectItem={onSelectItem}
    />
  );
}

const drillIntoInsurance = () =>
  fireEvent.click(
    screen.getAllByRole("button").find((s) => s.getAttribute("aria-label")?.includes("Insurance"))!
  );

describe("TierDoughnut", () => {
  it("renders the tier total, one d3 arc per subcategory and the legend", () => {
    const { container } = renderDoughnut();
    expect(screen.getByText("£1,650")).toBeTruthy();
    // One <path> per subcategory, each with real arc path data from arc()/pie().
    const paths = container.querySelectorAll("svg path");
    expect(paths.length).toBe(mockSubcategories.length);
    paths.forEach((p) => expect(p.getAttribute("d")?.startsWith("M")).toBe(true));
    for (const name of ["Mortgage", "Insurance", "Utilities"]) {
      expect(screen.getByText(name)).toBeTruthy();
    }
  });

  it("shows 'No items' when subcategories is empty", () => {
    render(<TierDoughnut tier="committed" tierTotal={0} subcategories={[]} items={[]} />);
    expect(screen.getByText("No items")).toBeTruthy();
  });

  it("drills down on segment click, then returns on back click", () => {
    renderDoughnut();
    drillIntoInsurance();
    expect(screen.getByText("Home Insurance")).toBeTruthy();
    expect(screen.getByText("Car Insurance")).toBeTruthy();
    expect(screen.getByText("£300")).toBeTruthy(); // centre shows the subcategory total

    fireEvent.click(screen.getByText("Back"));
    expect(screen.getByText("Mortgage")).toBeTruthy();
    expect(screen.getByText("£1,650")).toBeTruthy();
    expect(screen.queryByText("Back")).toBeNull();
  });

  it("opens an item from its drill-down row", () => {
    const onSelectItem = mock((_id: string) => {});
    renderDoughnut(onSelectItem);
    drillIntoInsurance();
    fireEvent.click(screen.getByRole("button", { name: /Car Insurance/ }));
    expect(onSelectItem).toHaveBeenCalledWith("i2");
  });

  it("leaves drill-down rows as plain text without an item handler", () => {
    renderDoughnut();
    drillIntoInsurance();
    expect(screen.queryByRole("button", { name: /Car Insurance/ })).toBeNull();
  });
});
