import { describe, it, expect, mock } from "bun:test";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import type { ComponentProps } from "react";
import ItemRow from "./ItemRow";
import { TIERS } from "@/config/tiers";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { collapseVariants } from "@/utils/motion";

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

describe("ItemRow — open and close animation", () => {
  // ItemAreaRow passes an AnimatePresence as children and gates it on isExpanded
  // itself. ItemRow must render children while collapsed too, or AnimatePresence
  // mounts with the row's opening (so `initial={false}` skips the entrance) and
  // unmounts with its closing (so no exit runs).
  function Row({ expanded }: { expanded: boolean }) {
    return (
      <MotionConfig reducedMotion="never">
        <ItemRow
          item={baseItem}
          config={TIERS.committed}
          isExpanded={expanded}
          onToggle={() => {}}
          now={new Date("2026-01-15T00:00:00Z")}
        >
          <AnimatePresence initial={false}>
            {expanded && (
              <motion.div key="detail" data-testid="detail" {...collapseProps}>
                detail
              </motion.div>
            )}
          </AnimatePresence>
        </ItemRow>
      </MotionConfig>
    );
  }
  const collapseProps = {
    variants: collapseVariants(false),
    initial: "initial",
    animate: "animate",
    exit: "exit",
  } as const;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it("fades the detail in when the row opens", async () => {
    const view = renderWithProviders(<Row expanded={false} />);
    view.rerender(<Row expanded />);
    // It enters from its initial state; mounted without an entrance it would
    // show at full opacity at once. Timing-free, so a loaded machine can't flake it.
    const detail = screen.getByTestId("detail");
    expect(Number(detail.style.opacity)).toBe(0);
    for (let i = 0; i < 50 && Number(detail.style.opacity) < 1; i++) await wait(20);
    expect(Number(detail.style.opacity)).toBe(1);
  });

  it("keeps the detail while it fades out when the row closes", async () => {
    const view = renderWithProviders(<Row expanded={false} />);
    view.rerender(<Row expanded />);
    await wait(300);
    view.rerender(<Row expanded={false} />);
    // Still there as the close begins (the old bug removed it at once), then gone.
    expect(screen.queryByTestId("detail")).not.toBeNull();
    for (let i = 0; i < 50 && screen.queryByTestId("detail"); i++) await wait(20);
    expect(screen.queryByTestId("detail")).toBeNull();
  });
});
