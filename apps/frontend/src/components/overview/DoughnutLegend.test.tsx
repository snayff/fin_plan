import { describe, it, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { DoughnutLegend } from "./DoughnutLegend";

const entries = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ colour: `#${i}${i}${i}`, label: `Item ${i + 1}` }));

describe("DoughnutLegend", () => {
  it("renders all entries (with labels) when there are exactly 7", () => {
    render(<DoughnutLegend entries={entries(7)} />);
    for (let i = 1; i <= 7; i++) expect(screen.getByText(`Item ${i}`)).toBeTruthy();
    expect(screen.queryByText("others")).toBeNull();
  });

  it("aggregates overflow entries as 'N others'", () => {
    render(<DoughnutLegend entries={entries(9)} />);
    // First 6 visible, 7th is "3 others"
    expect(screen.getByText("Item 1")).toBeTruthy();
    expect(screen.getByText("Item 6")).toBeTruthy();
    expect(screen.queryByText("Item 7")).toBeNull();
    expect(screen.getByText("3 others")).toBeTruthy();
  });
});
