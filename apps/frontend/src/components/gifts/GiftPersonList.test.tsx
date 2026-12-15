import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: { showPence: false } }),
}));

import { GiftPersonList } from "./GiftPersonList";

const person = (id: string, name: string, o: Record<string, unknown>) => ({
  id,
  name,
  notes: null,
  sortOrder: 0,
  plannedCount: 0,
  boughtCount: 0,
  ...o,
});
const sample = [
  person("p1", "Mum", {
    isHouseholdMember: true,
    plannedTotal: 150,
    spentTotal: 60,
    hasOverspend: false,
  }),
  person("p2", "Dad", {
    isHouseholdMember: false,
    plannedTotal: 300,
    spentTotal: 320,
    hasOverspend: true,
  }),
] as any;

describe("GiftPersonList", () => {
  it("renders one row per person with totals, household badge and overspend dot", () => {
    render(<GiftPersonList people={sample} onSelect={() => {}} />);
    expect(screen.getByText("Mum")).toBeInTheDocument();
    expect(screen.getByText("Dad")).toBeInTheDocument();
    const mum = screen.getByTestId("person-row-p1");
    expect(mum).toHaveTextContent("£150");
    expect(mum).toHaveTextContent(/household/i);
    expect(screen.getByTestId("overspend-dot-p2")).toBeInTheDocument();
    expect(screen.queryByTestId("overspend-dot-p1")).toBeNull();
  });

  it("invokes onSelect with the person id when row is clicked", () => {
    const onSelect = mock(() => {});
    render(<GiftPersonList people={sample} onSelect={onSelect} />);
    fireEvent.click(screen.getByTestId("person-row-p1"));
    expect(onSelect).toHaveBeenCalledWith("p1");
  });

  it("renders empty state when no people", () => {
    render(<GiftPersonList people={[]} onSelect={() => {}} />);
    expect(screen.getByText(/select a person to start planning/i)).toBeInTheDocument();
  });
});
