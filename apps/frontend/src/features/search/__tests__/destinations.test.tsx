/**
 * Search destination contract. Every searchable kind and every create action
 * is opened on its real destination page — real hooks, services and router,
 * data served asynchronously by MSW like a cold deep link — and must land:
 * the result's row/detail shows, or the add form opens.
 *
 * Adding a kind to SearchResultKindEnum or an entry to CREATE_ACTIONS fails
 * here until it has a check below, so a destination can't ship unwired.
 */
import { describe, it, expect, afterEach } from "bun:test";
import { createQueryClient } from "@/lib/queryClient";
import type { ReactElement } from "react";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { SearchResultKindEnum, type SearchResult, type SearchResultKind } from "@finplan/shared";
import { server } from "@/test/msw/server";
import { mockRoute, parseFor } from "@/test/msw/contract";
import {
  HOUSEHOLD_ID,
  committedItemFixture,
  discretionaryItemFixture,
  incomeSourceFixture,
} from "@/test/msw/fixtures";
import TierPage from "@/components/tier/TierPage";
import AssetsPage from "@/pages/AssetsPage";
import GiftsPage from "@/pages/GiftsPage";
import { RESULT_DESTINATIONS } from "../destinations";
import { CREATE_ACTIONS, type PaletteAction } from "../actions";

const NOW = "2026-10-01T00:00:00.000Z";

// ─── Fixtures: every target lives in a NON-default panel ─────────────────────
// The default handlers serve two or more subcategories per tier
// (`sub-<tier>-1`, `sub-<tier>-2`, …); each tier's item sits in the second.

const ITEM = { amount: 100, lastReviewedAt: NOW, createdAt: NOW, updatedAt: NOW };

const TIER_ITEMS = {
  income: () =>
    incomeSourceFixture({
      ...ITEM,
      id: "income-item",
      name: "Item income-item",
      subcategoryId: "sub-income-2",
    }),
  committed: () =>
    committedItemFixture({
      ...ITEM,
      id: "committed-item",
      name: "Item committed-item",
      subcategoryId: "sub-committed-2",
    }),
  discretionary: () =>
    discretionaryItemFixture({
      ...ITEM,
      id: "discretionary-item",
      name: "Item discretionary-item",
      subcategoryId: "sub-discretionary-2",
    }),
};

const holdingDefaults = {
  householdId: HOUSEHOLD_ID,
  memberId: null,
  growthRatePct: null,
  lastReviewedAt: NOW,
  disposedAt: null,
  disposalAccountId: null,
  createdAt: NOW,
  updatedAt: NOW,
  balances: [],
  currentBalance: 1000,
  currentBalanceDate: NOW,
};

const vehicle = () =>
  parseFor("GET /api/assets/assets/:type", [
    { ...holdingDefaults, id: "asset-1", name: "Holding asset-1", type: "Vehicle" },
  ]);

const pension = () =>
  parseFor("GET /api/assets/accounts/:type", [
    {
      ...holdingDefaults,
      id: "account-1",
      name: "Holding account-1",
      type: "Pension",
      monthlyContributionLimit: null,
      isISA: false,
      isaYearContribution: null,
      isCashflowLinked: false,
      linkedItems: [],
      monthlyContribution: 0,
      spareMonthly: null,
      isOverCap: false,
      hasSpareCapacityNudge: false,
      higherRateTarget: null,
      effectiveGrowthRatePct: null,
    },
  ]);

const giftPersonRow = {
  id: "gp-1",
  name: "Aunt Clare",
  notes: null,
  sortOrder: 0,
  isHouseholdMember: false,
  plannedCount: 0,
  boughtCount: 0,
  plannedTotal: 0,
  spentTotal: 0,
  hasOverspend: false,
};

const giftConfigPerson = {
  id: "gp-1",
  name: "Aunt Clare",
  notes: null,
  sortOrder: 0,
  memberId: null,
  plannedCount: 0,
  boughtCount: 0,
};

const giftEvent = {
  id: "ge-1",
  householdId: HOUSEHOLD_ID,
  name: "Graduation",
  dateType: "personal" as const,
  dateMonth: null,
  dateDay: null,
  isLocked: false,
  sortOrder: 0,
  createdAt: NOW,
  updatedAt: NOW,
};

function serveFixtures() {
  server.use(
    mockRoute("GET /api/waterfall/income", () => [TIER_ITEMS.income()]),
    mockRoute("GET /api/waterfall/committed", () => [TIER_ITEMS.committed()]),
    mockRoute("GET /api/waterfall/discretionary", () => [TIER_ITEMS.discretionary()]),
    mockRoute("GET /api/assets/assets/:type", ({ params }) =>
      params.type === "Vehicle" ? vehicle() : []
    ),
    mockRoute("GET /api/assets/accounts/:type", ({ params }) =>
      params.type === "Pension" ? pension() : []
    ),
    mockRoute("GET /api/gifts/settings", { mode: "independent", syncedDiscretionaryItemId: null }),
    mockRoute("GET /api/gifts/state", {
      mode: "independent",
      year: new Date().getFullYear(),
      isReadOnly: false,
      budget: {
        annualBudget: 0,
        planned: 0,
        spent: 0,
        plannedOverBudgetBy: 0,
        spentOverBudgetBy: 0,
      },
      people: [giftPersonRow],
      rolloverPending: false,
    }),
    mockRoute("GET /api/gifts/people/:id", { person: giftPersonRow, allocations: [] }),
    mockRoute("GET /api/gifts/config/people", [giftConfigPerson]),
    mockRoute("GET /api/gifts/config/events", [giftEvent])
  );
}

// ─── Destination pages ───────────────────────────────────────────────────────

const PAGES: Record<string, () => ReactElement> = {
  "/income": () => <TierPage tier="income" />,
  "/committed": () => <TierPage tier="committed" />,
  "/discretionary": () => <TierPage tier="discretionary" />,
  "/assets": () => <AssetsPage />,
  "/gifts": () => <GiftsPage />,
};

function openAt(route: string, params: Record<string, string>) {
  const page = PAGES[route];
  if (!page) throw new Error(`No destination page registered for ${route}`);
  const qc = createQueryClient({ defaultOptions: { queries: { retry: false } } });
  const search = new URLSearchParams(params).toString();
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`${route}${search ? `?${search}` : ""}`]}>
        <Routes>
          <Route path={route} element={page()} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

/** The row marked for search focus renders and receives the highlight. */
async function expectFocused(id: string) {
  await waitFor(() => {
    const el = document.querySelector(`[data-search-focus="${id}"]`);
    expect(el).not.toBeNull();
    expect(el!.classList.contains("search-focus-pulse")).toBe(true);
  });
}

const result = (kind: SearchResultKind, id: string, extra: Partial<SearchResult> = {}) =>
  ({ kind, id, name: id, subtitle: "", route: "", focusId: id, ...extra }) as SearchResult;

// ─── Per-kind and per-action checks (the contract) ───────────────────────────

const RESULT_CHECKS: Record<
  SearchResultKind,
  { result: SearchResult; lands: () => Promise<void> }
> = {
  income_source: {
    result: result("income_source", "income-item", { subcategoryId: "sub-income-2" }),
    lands: () => expectFocused("income-item"),
  },
  committed_item: {
    result: result("committed_item", "committed-item", { subcategoryId: "sub-committed-2" }),
    lands: () => expectFocused("committed-item"),
  },
  discretionary_item: {
    result: result("discretionary_item", "discretionary-item", {
      subcategoryId: "sub-discretionary-2",
    }),
    lands: () => expectFocused("discretionary-item"),
  },
  asset: {
    result: result("asset", "asset-1", { type: "Vehicle" }),
    lands: () => expectFocused("asset-1"),
  },
  account: {
    result: result("account", "account-1", { type: "Pension" }),
    lands: () => expectFocused("account-1"),
  },
  gift_person: {
    result: result("gift_person", "gp-1"),
    // The person's detail view (breadcrumb + name) replaces the people list.
    lands: async () => {
      await screen.findByTestId("gifts-breadcrumb-back");
      expect(screen.getByText("Aunt Clare")).toBeTruthy();
      expect(screen.queryByTestId("person-row-gp-1")).toBeNull();
    },
  },
  gift_event: {
    result: result("gift_event", "ge-1"),
    lands: () => expectFocused("ge-1"),
  },
};

const ADD_CHECKS: Record<string, () => Promise<void>> = {
  "create.income": async () => void (await screen.findByLabelText("Name")),
  "create.committed": async () => void (await screen.findByLabelText("Name")),
  "create.discretionary": async () => void (await screen.findByLabelText("Name")),
  "create.asset": async () => void (await screen.findByLabelText("Name")),
  "create.account": async () => void (await screen.findByLabelText("Name")),
  "create.gift-person": async () =>
    void (await screen.findByPlaceholderText("e.g. Mum, Best friend")),
  "create.gift-event": async () =>
    void (await screen.findByPlaceholderText("e.g. Halloween, Anniversary")),
};

afterEach(() => cleanup());

describe("search result destinations", () => {
  for (const kind of SearchResultKindEnum.options) {
    it(`${kind} lands on its row`, async () => {
      const check = RESULT_CHECKS[kind];
      expect(check, `no destination check for search kind "${kind}"`).toBeDefined();
      serveFixtures();
      const { route, params } = RESULT_DESTINATIONS[kind](check.result);
      openAt(route, params);
      await check.lands();
    });
  }
});

describe("create action destinations", () => {
  for (const action of CREATE_ACTIONS as PaletteAction[]) {
    it(`${action.id} opens its add form`, async () => {
      const check = ADD_CHECKS[action.id];
      expect(check, `no destination check for create action "${action.id}"`).toBeDefined();
      serveFixtures();
      openAt(action.route, { add: action.addParam ?? "" });
      await check!();
    });
  }
});
