/**
 * TierPage — shell, URL params (?subcategory, ?add, ?focus), shortfall strip,
 * the add-item flow driven with userEvent, and the serious/critical axe policy.
 */
import { describe, it, expect, mock, beforeEach } from "bun:test";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { renderWithProviders } from "@/test/helpers/render";
import { expectNoA11yViolations } from "@/test/helpers/axe";
import type { TierKey } from "@/config/tiers";
import type { TierShortfallResult } from "@/hooks/useShortfall";

const subcategories = [
  { id: "sub-1", name: "Housing", tier: "committed", sortOrder: 0, isLocked: false },
  { id: "sub-2", name: "Utilities", tier: "committed", sortOrder: 1, isLocked: false },
];

const makeItem = (id: string, name: string, subcategoryId: string, amount: number) => ({
  id,
  name,
  amount,
  spendType: "monthly",
  subcategoryId,
  notes: null,
  dueDate: null,
  lastReviewedAt: new Date("2026-10-01"),
  createdAt: new Date("2026-01-01"),
  sortOrder: 0,
  memberId: null,
  lifecycleState: "active",
});

// `loaded = false` simulates the queries still pending.
let loaded = true;
let items: ReturnType<typeof makeItem>[] = [];
let shortfall: Partial<TierShortfallResult> = {};

// Capture the payload the page submits so we assert real outcomes, not testids.
const createItemMutate = mock(async (payload: Record<string, unknown>) => ({
  id: "new-item",
  ...payload,
}));
const mutation = () => ({ isPending: false, mutateAsync: async () => ({}) });

mock.module("@/hooks/useWaterfall", () => ({
  useSubcategories: () =>
    loaded ? { isLoading: false, data: subcategories } : { isLoading: true, data: undefined },
  useTierItems: () =>
    loaded ? { isLoading: false, data: items } : { isLoading: true, data: undefined },
  useCreateItem: () => ({ isPending: false, mutateAsync: createItemMutate }),
  useDeleteItem: mutation,
  useTierUpdateItem: mutation,
  useConfirmWaterfallItem: mutation,
  useCreatePeriod: mutation,
  useDeletePeriod: mutation,
  useUpdatePeriod: mutation,
}));

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: { showPence: false } }),
  useHouseholdMembers: () => ({ data: [] }),
  getStalenessMonths: () => 12,
}));

mock.module("@/hooks/useGifts", () => ({
  useGiftPlannerSettings: () => ({ data: undefined }),
}));

mock.module("@/hooks/useShortfall", () => ({
  useTierShortfall: () => ({
    items: [],
    count: 0,
    daysToFirst: null,
    balanceToday: 0,
    lowest: null,
    isLive: false,
    ...shortfall,
  }),
}));

const { default: TierPage } = await import("./TierPage");

function LocationProbe() {
  return <output data-testid="location">{useLocation().search}</output>;
}

function Page({ tier = "committed" }: { tier?: TierKey }) {
  return (
    <>
      <TierPage tier={tier} />
      <LocationProbe />
    </>
  );
}

function renderTier(search = "", tier: TierKey = "committed") {
  return renderWithProviders(<Page tier={tier} />, { initialEntries: [`/${tier}${search}`] });
}

const location = () => screen.getByTestId("location").textContent;

beforeEach(() => {
  loaded = true;
  items = [];
  shortfall = {};
  createItemMutate.mockClear();
});

describe("TierPage shell and subcategory selection", () => {
  it("renders the page shell with data-page and subcategories in the left aside nav", () => {
    renderTier();
    const page = screen.getByTestId("tier-page-committed");
    expect(page.getAttribute("data-page")).toBe("committed");
    expect(screen.getAllByText("Housing").length).toBeGreaterThan(0);
    expect(screen.getByText("Utilities")).toBeTruthy();
    expect(document.querySelector("aside nav[aria-label='Subcategories']")).toBeTruthy();
  });

  it.each([
    ["the first subcategory by default", "", "sub-1"],
    ["the subcategory from the URL ?subcategory= param", "?subcategory=sub-2", "sub-2"],
  ])("selects %s", (_label, search, id) => {
    renderTier(search);
    expect(screen.getByTestId(`subcategory-row-${id}`).getAttribute("aria-current")).toBe("true");
  });

  it("keeps a deep-linked ?subcategory= while subcategories are still loading (#140)", async () => {
    loaded = false;
    renderTier("?subcategory=sub-2");
    // Flush pending effects: the invalid-value clear must NOT fire while data is pending.
    await act(async () => {});
    expect(location()).toBe("?subcategory=sub-2");
  });
});

describe("TierPage shortfall AttentionStrip", () => {
  const shortfallItem = (itemId: string, itemName: string, dueDate: string, amount: number) => ({
    itemType: "committed_item" as const,
    itemId,
    itemName,
    tierKey: "committed" as const,
    dueDate,
    amount,
  });
  const live = { daysToFirst: 12, balanceToday: 540, lowest: { value: -123, date: "2026-05-08" } };

  it("renders on the Committed tier when shortfall items exist", async () => {
    shortfall = {
      ...live,
      items: [
        shortfallItem("c1", "Council Tax", "2026-05-08", 420),
        shortfallItem("c2", "Car Insurance", "2026-05-14", 540),
      ],
      count: 2,
      isLive: true,
    };
    renderTier();
    expect(await screen.findByText(/Cashflow won't cover/)).toBeInTheDocument();
    expect(screen.getByText(/2 items/)).toBeInTheDocument();
  });

  it("does NOT render on the Income tier", () => {
    shortfall = {
      ...live,
      items: [shortfallItem("c1", "Council Tax", "2026-05-08", 420)],
      count: 1,
      isLive: true,
    };
    renderTier("", "income");
    expect(screen.queryByText(/Cashflow won't cover/)).toBeNull();
  });
});

describe("TierPage ?add=1 and the add-item flow (userEvent)", () => {
  it("does not show the add-item form without ?add", () => {
    renderTier();
    expect(screen.queryByLabelText("Name")).toBeNull();
  });

  it("submits the typed name + amount when the user fills and saves the add form", async () => {
    const user = userEvent.setup();
    // ?add=1 opens the add form on mount (initialIsAdding).
    renderTier("?add=1");
    // Save is disabled until a name is entered — verify the guard, then type.
    const saveButton = screen.getByRole("button", { name: /^save$/i }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);
    await user.type(screen.getByLabelText("Name"), "Council Tax");
    await user.type(screen.getByLabelText("Amount"), "180");
    expect(saveButton.disabled).toBe(false);
    await user.click(saveButton);

    await waitFor(() => expect(createItemMutate).toHaveBeenCalledTimes(1));
    const payload = createItemMutate.mock.calls[0]![0];
    expect(payload).toMatchObject({ name: "Council Tax", amount: 180, subcategoryId: "sub-1" });
    // Committed tier requires a due date; the form defaults it to a real date.
    expect(payload.dueDate).toBeTruthy();
  });

  it("cancels the add form without submitting when the user clicks Cancel", async () => {
    const user = userEvent.setup();
    renderTier("?add=1");
    await user.type(screen.getByLabelText("Name"), "Discarded");
    await user.click(screen.getByRole("button", { name: /^cancel$/i }));
    // The form's exit is animated, so assert on the mutation rather than DOM removal.
    expect(createItemMutate).not.toHaveBeenCalled();
  });
});

describe("TierPage search deep link", () => {
  it("cold load: focuses a row in a non-default subcategory once data arrives", async () => {
    loaded = false;
    items = [
      makeItem("item-rent", "Rent", "sub-1", 1200),
      makeItem("item-power", "Electricity", "sub-2", 90),
    ];
    const { rerender } = renderTier("?subcategory=sub-2&focus=item-power");
    // While loading nothing is focused and the param is kept for later.
    expect(location()).toContain("focus=item-power");

    loaded = true;
    rerender(<Page />);

    const row = await screen.findByTestId("item-row-item-power");
    const target = row.closest("[data-search-focus]")!;
    expect(target.getAttribute("data-search-focus")).toBe("item-power");
    await waitFor(() => expect(target.classList.contains("search-focus-pulse")).toBe(true));
    // Focus consumed; the subcategory selection stays so the row remains visible.
    await waitFor(() => expect(location()).toBe("?subcategory=sub-2"));
    expect(screen.queryByTestId("item-row-item-rent")).toBeNull(); // default sub not shown
  });
});

describe("TierPage — a11y (serious/critical)", () => {
  it.each([
    ["the default (list) view", ""],
    ["the add form open", "?add=1"],
  ])("has no serious/critical axe violations in %s", async (_label, search) => {
    const { container } = renderTier(search);
    if (search) await screen.findByLabelText("Name");
    await expectNoA11yViolations(container);
  });
});
