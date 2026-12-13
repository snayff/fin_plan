import React from "react";
import { describe, it, expect, mock } from "bun:test";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import SubcategoryList from "./SubcategoryList";
import { TIERS } from "@/config/tiers";
import type { TierItemRow } from "@/hooks/useWaterfall";

mock.module("@/hooks/useAnimatedValue", () => ({
  useAnimatedValue: (target: number) => target,
}));

mock.module("framer-motion", () => ({
  motion: {
    div: ({
      children,
      variants: _v,
      initial: _i,
      animate: _a,
      layoutId,
      transition: _t,
      ...props
    }: any) => React.createElement("div", { "data-layout-id": layoutId, ...props }, children),
    nav: ({ children, variants: _v, initial: _i, animate: _a, ...props }: any) =>
      React.createElement("nav", props, children),
    button: ({ children, variants: _v, initial: _i, animate: _a, ...props }: any) =>
      React.createElement("button", props, children),
  },
  LayoutGroup: ({ children }: any) => React.createElement(React.Fragment, null, children),
  AnimatePresence: ({ children }: any) => React.createElement(React.Fragment, null, children),
}));

const motionUtils = { usePrefersReducedMotion: mock(() => false) };
mock.module("@/utils/motion", () => motionUtils);

const subcategories = [
  { id: "sub-housing", name: "Housing", tier: "committed" as const, sortOrder: 0, isLocked: false },
  {
    id: "sub-utilities",
    name: "Utilities",
    tier: "committed" as const,
    sortOrder: 1,
    isLocked: false,
  },
];

const makeTotals = (housingItems: TierItemRow[] = []) => ({
  "sub-housing": {
    subcategoryId: "sub-housing",
    name: "Housing",
    total: 1200,
    items: housingItems,
  },
  "sub-utilities": { subcategoryId: "sub-utilities", name: "Utilities", total: 300, items: [] },
});

function renderList(selectedId = "sub-housing", props: Record<string, unknown> = {}) {
  return renderWithProviders(
    <SubcategoryList
      tier="committed"
      config={TIERS.committed}
      subcategories={subcategories}
      subcategoryTotals={makeTotals()}
      selectedId={selectedId}
      onSelect={() => {}}
      isLoading={false}
      {...props}
    />
  );
}

const row = (id: string) => screen.getByTestId(`subcategory-row-${id}`);

describe("SubcategoryList", () => {
  it("renders every row with its amount; only the selected one is aria-current", () => {
    renderList("sub-housing");
    expect(row("sub-housing").getAttribute("aria-current")).toBe("true");
    expect(row("sub-utilities").getAttribute("aria-current")).toBeNull();
    expect(screen.getByText(/1,200/)).toBeTruthy();
    expect(screen.getByText(/300/)).toBeTruthy();
  });

  it("calls onSelect when a row is clicked", () => {
    const onSelect = mock(() => {});
    renderList("sub-housing", { onSelect });
    fireEvent.click(row("sub-utilities"));
    expect(onSelect).toHaveBeenCalledWith("sub-utilities");
  });

  it("unselected row uses tier colour for hover background", () => {
    renderList("sub-housing");
    expect(row("sub-utilities").className).toContain("hover:bg-tier-committed/5");
  });

  it("shows amber stale dot when any item in the subcategory is stale", () => {
    const staleItem: TierItemRow = {
      id: "item-stale",
      name: "Rent",
      lastReviewedAt: new Date("2024-01-01"),
      createdAt: new Date("2024-01-01"),
      dueDate: new Date("2024-01-01"),
      amount: 100,
      spendType: "monthly",
      subcategoryId: "sub-housing",
      notes: null,
      memberId: null,
      sortOrder: 0,
    };
    renderList("sub-housing", {
      subcategoryTotals: makeTotals([staleItem]),
      now: new Date("2026-01-15"),
      stalenessMonths: 6,
    });
    expect(screen.getByTestId("stale-dot-sub-housing")).toBeTruthy();
    expect(screen.queryByTestId("stale-dot-sub-utilities")).toBeNull();
  });

  it("calls usePrefersReducedMotion to respect reduced motion preference", () => {
    motionUtils.usePrefersReducedMotion.mockClear();
    renderList();
    expect(motionUtils.usePrefersReducedMotion).toHaveBeenCalled();
  });

  it("renders the layoutId indicator for the selected subcategory only", () => {
    const { container } = renderList("sub-housing");
    const indicators = container.querySelectorAll(
      '[data-layout-id="subcategory-indicator-committed"]'
    );
    expect(indicators.length).toBe(1);
  });
});
