import { describe, it, expect } from "bun:test";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import type { AccountItem, AssetItem, IsaMemberPosition } from "@finplan/shared";
import { HoldingItemArea } from "./HoldingItemArea";
import { renderWithProviders } from "@/test/helpers/render";
import { server } from "@/test/msw/server";
import { mockError, mockRoute } from "@/test/msw/contract";
import { isaAllowanceFixture } from "@/test/msw/fixtures";

const NOW = new Date().toISOString();
const T0 = "2025-01-01T00:00:00.000Z";

function makeAsset(overrides: Partial<AssetItem> = {}): AssetItem {
  return {
    id: "as1",
    name: "Family Home",
    type: "Property",
    householdId: "h1",
    memberId: null,
    growthRatePct: null,
    lastReviewedAt: null,
    disposedAt: null,
    disposalAccountId: null,
    createdAt: T0,
    updatedAt: T0,
    currentBalance: 250000,
    currentBalanceDate: "2025-06-01T00:00:00.000Z",
    balances: [],
    ...overrides,
  };
}

function isaAccount(o: Partial<AccountItem> & { id: string; name: string }): AccountItem {
  return {
    householdId: "h1",
    memberId: null,
    type: "Savings",
    growthRatePct: null,
    monthlyContributionLimit: null,
    isISA: true,
    isaYearContribution: 0,
    isCashflowLinked: false,
    lastReviewedAt: NOW,
    disposedAt: null,
    disposalAccountId: null,
    createdAt: NOW,
    updatedAt: NOW,
    balances: [],
    linkedItems: [],
    currentBalance: 0,
    currentBalanceDate: null,
    monthlyContribution: 0,
    spareMonthly: null,
    isOverCap: false,
    hasSpareCapacityNudge: false,
    higherRateTarget: null,
    effectiveGrowthRatePct: null,
    ...o,
  };
}

/** Register the active + disposed list endpoints for a Property asset type. */
function useAssets(active: AssetItem[], disposed: AssetItem[] = active) {
  server.use(
    mockRoute("GET /api/assets/assets/:type", ({ request }) =>
      new URL(request.url).searchParams.get("disposed") === "true" ? disposed : active
    )
  );
}

/** Register the ISA allowance + account list endpoints. */
function useAccounts(byMember: IsaMemberPosition[], accounts: AccountItem[] = []) {
  server.use(
    mockRoute("GET /api/assets/accounts/isa-allowance", {
      ...isaAllowanceFixture,
      taxYearStart: "2026-04-06",
      taxYearEnd: "2027-04-05",
      daysRemaining: 200,
      annualLimit: 20000,
      byMember,
    }),
    mockRoute("GET /api/assets/accounts/:type", accounts)
  );
}

const position = (
  memberId: string,
  name: string,
  used: number,
  forecast: number
): IsaMemberPosition => ({
  memberId,
  name,
  used,
  forecast,
  forecastedYearTotal: used + forecast,
  monthlyPlanned: 0,
  estimatedFlag: false,
});

const renderAssets = (props: { initialIsAdding?: boolean } = {}) =>
  renderWithProviders(<HoldingItemArea kind="asset" type="Property" {...props} />);

describe("HoldingItemArea (assets)", () => {
  it("renders the type header, count and total once loaded", async () => {
    useAssets([makeAsset()]);
    renderAssets();
    expect(await screen.findByText("Family Home")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Property" })).toBeInTheDocument();
    expect(screen.getByText("1 item")).toBeInTheDocument();
  });

  it("shows the empty state, and opens the add form from the header add button", async () => {
    useAssets([]);
    renderAssets();
    await screen.findByText(/Add your first Property/);
    fireEvent.click(screen.getAllByRole("button", { name: "+ Add" })[0]!);
    expect(await screen.findByLabelText("Name")).toBeInTheDocument();
  });

  it("shows an error state with a retry button when the list fails", async () => {
    server.use(mockError("GET /api/assets/assets/:type", 500, "Internal server error"));
    renderAssets();
    expect(await screen.findByText("Couldn't load Property items.")).toBeInTheDocument();
    expect(screen.getByText("Failed to load")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("starts with the add form open when initialIsAdding is set", async () => {
    useAssets([]);
    renderAssets({ initialIsAdding: true });
    expect(await screen.findByLabelText("Name")).toBeInTheDocument();
  });

  it("renders a collapsible Disposed section whose items open the delete confirmation", async () => {
    useAssets(
      [],
      [makeAsset({ id: "as2", name: "Old Flat", disposedAt: "2020-01-01T00:00:00.000Z" })]
    );
    renderAssets();
    fireEvent.click(await screen.findByRole("button", { name: /Disposed \(1\)/ }));
    expect(await screen.findByText("Old Flat")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(screen.getByText(/will be permanently removed/)).toBeInTheDocument()
    );
  });

  it("corrects the latest valuation when the equity value is edited", async () => {
    const latest = {
      id: "b-latest",
      assetId: "as1",
      value: 250000,
      date: "2025-06-01T00:00:00.000Z",
      note: null,
      createdAt: "2025-06-01T00:00:00.000Z",
    };
    useAssets([makeAsset({ balances: [latest] })]);
    let patched: { url: string; body: unknown } | null = null;
    server.use(
      mockRoute("PATCH /api/assets/assets/:id", () => {
        const { balances: _b, currentBalance: _c, currentBalanceDate: _d, ...asset } = makeAsset();
        return asset;
      }),
      mockRoute("PATCH /api/assets/assets/:id/balances/:balanceId", async ({ request }) => {
        patched = { url: new URL(request.url).pathname, body: await request.json() };
        return { ...latest, value: 240000 };
      })
    );

    renderAssets();
    fireEvent.click(await screen.findByText("Family Home"));
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.change(await screen.findByLabelText("Equity value"), {
      target: { value: "240000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(patched).toEqual({
        url: "/api/assets/assets/as1/balances/b-latest",
        body: { value: 240000 },
      })
    );
  });
});

describe("HoldingItemArea (accounts) — Savings ISA indicator", () => {
  const alice = position("m1", "Alice", 5000, 0);

  it("mounts the IsaAllowanceIndicator below the account list for Savings", async () => {
    useAccounts([alice]);
    renderWithProviders(<HoldingItemArea kind="account" type="Savings" />);
    expect(await screen.findByTestId("isa-allowance-indicator")).toBeInTheDocument();
  });

  it("does not mount the indicator for non-Savings types", async () => {
    useAccounts([alice]);
    renderWithProviders(<HoldingItemArea kind="account" type="Current" />);
    await waitFor(() => expect(screen.queryByTestId("isa-allowance-indicator")).toBeNull());
  });

  it("shows amber dot on an ISA row whose member is forecast over the cap", async () => {
    useAccounts(
      [position("m2", "Bob", 14000, 9000)],
      [isaAccount({ id: "a1", name: "Bob ISA", memberId: "m2", isaYearContribution: 14000 })]
    );
    renderWithProviders(<HoldingItemArea kind="account" type="Savings" />);
    expect(await screen.findByTestId("account-row-dot-a1")).toBeInTheDocument();
  });

  it("does not show amber dot on an ISA row whose member is within the forecast cap", async () => {
    useAccounts(
      [position("m1", "Alice", 5000, 3000)],
      [isaAccount({ id: "a2", name: "Alice ISA", memberId: "m1", isaYearContribution: 5000 })]
    );
    renderWithProviders(<HoldingItemArea kind="account" type="Savings" />);
    await screen.findByText("Alice ISA");
    await waitFor(() => expect(screen.queryByTestId("account-row-dot-a2")).toBeNull());
  });
});
