import { describe, it, expect, mock } from "bun:test";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import type { TierItemRow } from "@/hooks/useWaterfall";

const mutation = () => ({ mutateAsync: mock(() => Promise.resolve()), isPending: false });
mock.module("@/hooks/useWaterfall", () => ({
  useCreateItem: mutation,
  useTierUpdateItem: mutation,
  useConfirmWaterfallItem: mutation,
  useDeleteItem: mutation,
  useCreatePeriod: mutation,
  useDeletePeriod: mutation,
  useUpdatePeriod: mutation,
}));

const { default: ItemArea } = await import("./ItemArea");
const { TIERS } = await import("@/config/tiers");

const makeItem = (overrides: Partial<TierItemRow> = {}): TierItemRow => ({
  id: "item-rent",
  name: "Rent",
  amount: 1200,
  spendType: "monthly",
  subcategoryId: "sub-housing",
  notes: null,
  dueDate: new Date("2026-01-01"),
  lastReviewedAt: new Date("2025-12-01"),
  createdAt: new Date("2025-12-01"),
  sortOrder: 0,
  memberId: null,
  ...overrides,
});

function renderArea(itemList: TierItemRow[] = [makeItem()]) {
  return renderWithProviders(
    <ItemArea
      tier="committed"
      config={TIERS.committed}
      subcategory={{
        id: "sub-housing",
        name: "Housing",
        tier: "committed",
        sortOrder: 0,
        isLocked: false,
      }}
      subcategories={[{ id: "sub-housing", name: "Housing" }]}
      items={itemList}
      isLoading={false}
      now={new Date("2026-01-15")}
    />
  );
}

describe("ItemArea", () => {
  it("renders the header, item count, rows and a 'View all' link to /waterfall#committed", () => {
    renderArea();
    expect(screen.getByText("Housing")).toBeTruthy();
    expect(screen.getByText(/1 item/i)).toBeTruthy();
    expect(screen.getByText("Rent")).toBeTruthy();
    const link = screen.getByRole("link", { name: /view all/i });
    expect(link.getAttribute("href")).toBe("/waterfall#committed");
  });

  it("shows the empty state in a callout card when no items", () => {
    const { container } = renderArea([]);
    expect(screen.getByText(/rent, mortgage, council tax/i)).toBeTruthy();
    expect(container.querySelector(".callout-card")).toBeTruthy();
  });

  it("shows add form when GhostAddButton is clicked", async () => {
    renderArea();
    fireEvent.click(screen.getByRole("button", { name: /\+ add/i }));
    await waitFor(() =>
      expect(screen.getByPlaceholderText("e.g. Mortgage, Council Tax")).toBeTruthy()
    );
  });

  it("expands the accordion on row click and collapses it on a second click", async () => {
    renderArea();
    fireEvent.click(screen.getByTestId("item-row-item-rent"));
    await waitFor(() => expect(screen.getByText("Notes")).toBeTruthy());
    fireEvent.click(screen.getByTestId("item-row-item-rent"));
    // The accordion now fades out before it leaves (~200 ms in a browser). A plain
    // poll: under happy-dom, waitFor's own timers starve while framer's exit runs
    // (a 2 s timeout overran to 7 s). The final expect still fails on a real hang.
    for (let i = 0; i < 20 && screen.queryByText("Notes"); i++) {
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(screen.queryByText("Notes")).toBeNull();
  });
});

function renderGifts(opts: { synced: boolean; itemList?: TierItemRow[] }) {
  return renderWithProviders(
    <ItemArea
      tier="discretionary"
      config={TIERS.discretionary}
      subcategory={{
        id: "sub-gifts",
        name: "Gifts",
        tier: "discretionary",
        sortOrder: 3,
        isLocked: true,
      }}
      subcategories={[{ id: "sub-gifts", name: "Gifts" }]}
      items={opts.itemList ?? []}
      isLoading={false}
      now={new Date("2026-01-15")}
      lockedManager={opts.synced ? { label: "Gift Planner", path: "/gifts" } : undefined}
    />
  );
}

describe("ItemArea — Gifts subcategory", () => {
  it("synced: lock icon, 'Open Gift Planner' link, no '+ Add', synced empty state", () => {
    renderGifts({ synced: true });
    expect(screen.getByLabelText(/synced subcategory/i)).toBeTruthy();
    const link = screen.getByRole("link", { name: /open gift planner/i });
    expect(link.getAttribute("href")).toBe("/gifts");
    expect(screen.queryByRole("button", { name: /\+ add/i })).toBeNull();
    expect(screen.getByText(/managed in the gift planner/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /open gift planner/i })).toBeTruthy();
  });

  it("independent: no lock or planner link, '+ Add' shown, normal empty state", () => {
    renderGifts({ synced: false });
    expect(screen.queryByLabelText(/synced subcategory/i)).toBeNull();
    expect(screen.queryByRole("link", { name: /open gift planner/i })).toBeNull();
    // Empty-state CTA also renders a '+ Add' button, so at least one exists — the header one.
    expect(screen.getAllByRole("button", { name: /\+ add/i }).length).toBeGreaterThan(0);
    expect(screen.queryByText(/managed in the gift planner/i)).toBeNull();
  });

  // Read-only even before planner settings resolve (synced: false).
  it.each([true, false])(
    "planner-owned item expands read-only (synced: %p): links to the Gift Planner, no Edit",
    async (synced) => {
      const plannerItem = makeItem({
        id: "item-gifts",
        name: "Gifts",
        spendType: "yearly",
        subcategoryId: "sub-gifts",
        dueDate: null,
        lastReviewedAt: new Date("2026-01-01"),
        createdAt: new Date("2026-01-01"),
        isPlannerOwned: true,
      });
      renderGifts({ synced, itemList: [plannerItem] });
      fireEvent.click(screen.getByTestId("item-row-item-gifts"));
      const link = await screen.findByRole("link", { name: /managed in gift planner/i });
      expect(link.getAttribute("href")).toBe("/gifts");
      expect(screen.queryByRole("button", { name: /^edit$/i })).toBeNull();
    }
  );
});
