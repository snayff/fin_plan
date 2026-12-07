// apps/frontend/src/test/msw/fixtures.ts
//
// Wire-shaped fixtures for the default MSW handlers: one established household
// with one member and nothing else in it. Each fixture is parsed against its
// route's schema when this module loads, so a fixture cannot drift from what
// the backend sends. Tests that need data override a route with `mockRoute`.
import type { ApiResponse, ApiRoute, WaterfallTier } from "@finplan/shared";
import { parseFor } from "./contract";

const T = "2025-01-01T00:00:00.000Z";

function fixture<K extends ApiRoute>(key: K, body: ApiResponse<K>): ApiResponse<K> {
  return parseFor(key, body);
}

export const HOUSEHOLD_ID = "household-1";
export const USER_ID = "user-1";
export const MEMBER_ID = "member-1";

export const userFixture = fixture("GET /api/auth/me", {
  id: USER_ID,
  email: "test@test.com",
  name: "Test User",
  activeHouseholdId: HOUSEHOLD_ID,
  createdAt: T,
  updatedAt: T,
  preferences: {
    currency: "GBP",
    dateFormat: "DD/MM/YYYY",
    theme: "light",
    defaultInflationRate: 2.5,
  },
});

export const authSessionFixture = fixture("POST /api/auth/login", {
  user: userFixture,
  accessToken: "test-token",
});

export const householdFixture = fixture("POST /api/households", {
  id: HOUSEHOLD_ID,
  name: "Test Household",
  createdAt: T,
  updatedAt: T,
});

export const memberFixture = fixture("PATCH /api/households/:id/member-profiles/:memberId", {
  id: MEMBER_ID,
  householdId: HOUSEHOLD_ID,
  userId: USER_ID,
  name: "Test User",
  role: "owner",
  dateOfBirth: null,
  retirementYear: null,
  joinedAt: T,
  createdAt: T,
  updatedAt: T,
});

export const memberWithUserFixture = {
  ...memberFixture,
  user: { id: USER_ID, name: "Test User", email: "test@test.com" },
};

export const membershipsFixture = fixture("GET /api/households", [
  { ...memberFixture, household: { ...householdFixture, _count: { memberProfiles: 1 } } },
]);

export const householdDetailFixture = fixture("GET /api/households/:id", {
  ...householdFixture,
  memberProfiles: [memberWithUserFixture],
  invites: [],
});

export const inviteDetailFixture = fixture("GET /api/auth/invite/:token", {
  householdId: HOUSEHOLD_ID,
  householdName: "Test Household",
  emailRequired: true,
  maskedInvitedEmail: "i******@example.com",
});

export const settingsFixture = fixture("GET /api/settings", {
  id: "settings-1",
  householdId: HOUSEHOLD_ID,
  surplusBenchmarkPct: 10,
  isaAnnualLimit: 20000,
  isaYearStartMonth: 4,
  isaYearStartDay: 6,
  stalenessThresholds: {
    asset_item: 12,
    account_item: 3,
    income_source: 12,
    committed_item: 6,
    discretionary_item: 12,
  },
  currentRatePct: 0,
  savingsRatePct: 4,
  investmentRatePct: 7,
  pensionRatePct: 6,
  inflationRatePct: 2.5,
  showPence: false,
  waterfallTipDismissed: true,
  propertyRatePct: 3,
  vehicleRatePct: -15,
  otherAssetRatePct: 0,
  createdAt: T,
  updatedAt: T,
});

export const emptyWaterfallFixture = fixture("GET /api/waterfall", {
  income: { total: 0, byType: [], bySubcategory: [], monthly: [], nonMonthly: [], oneOff: [] },
  committed: {
    monthlyTotal: 0,
    monthlyAvg12: 0,
    bySubcategory: [],
    bills: [],
    nonMonthlyBills: [],
  },
  discretionary: {
    total: 0,
    bySubcategory: [],
    categories: [],
    savings: { total: 0, allocations: [] },
  },
  surplus: { amount: 0, percentOfIncome: 0 },
});

export const financialSummaryFixture = fixture("GET /api/waterfall/financial-summary", {
  current: { netWorth: null, income: 0, committed: 0, discretionary: 0, surplus: 0 },
  sparklines: { netWorth: [], income: [], committed: [], discretionary: [], surplus: [] },
});

const SUBCATEGORY_NAMES: Record<WaterfallTier, string[]> = {
  income: ["Salary", "Other"],
  committed: ["Housing", "Utilities", "Other"],
  discretionary: ["Food", "Savings", "Other"],
};

export function subcategoriesFixture(tier: WaterfallTier) {
  return fixture(
    "GET /api/waterfall/subcategories/:tier",
    SUBCATEGORY_NAMES[tier].map((name, i) => ({
      id: `sub-${tier}-${i + 1}`,
      householdId: HOUSEHOLD_ID,
      tier,
      name,
      sortOrder: i,
      isLocked: name === "Other" || name === "Savings",
      isDefault: true,
      lockedByPlanner: false,
      createdAt: T,
      updatedAt: T,
    }))
  );
}

export const assetsSummaryFixture = fixture("GET /api/assets/summary", {
  assetTotals: { Property: 0, Vehicle: 0, Other: 0 },
  accountTotals: { Current: 0, Savings: 0, Pension: 0, StocksAndShares: 0, Other: 0 },
  grandTotal: 0,
});

export const isaAllowanceFixture = fixture("GET /api/assets/accounts/isa-allowance", {
  taxYearStart: "2025-04-06",
  taxYearEnd: "2026-04-05",
  daysRemaining: 100,
  annualLimit: 20000,
  byMember: [],
  memberlessIsaCount: 0,
});

export const cashflowProjectionFixture = fixture("GET /api/cashflow/projection", {
  startingBalance: 0,
  latestKnownBalance: 0,
  windowStart: { year: 2025, month: 1 },
  months: [],
  projectedEndBalance: 0,
  tightestDip: { value: 0, date: "2025-01-01" },
  avgMonthlySurplus: 0,
  oldestLinkedBalanceDate: null,
  youngestLinkedBalanceDate: null,
  linkedAccountCount: 0,
});

export const cashflowMonthFixture = fixture("GET /api/cashflow/month", {
  year: 2025,
  month: 1,
  startingBalance: 0,
  endBalance: 0,
  netChange: 0,
  tightestPoint: { value: 0, day: 1 },
  amortisedDailyDiscretionary: 0,
  monthlyDiscretionaryTotal: 0,
  dailyTrace: [],
  events: [],
});

export const cashflowShortfallFixture = fixture("GET /api/cashflow/shortfall", {
  items: [],
  balanceToday: 0,
  lowest: { value: 0, date: "2025-01-01" },
  linkedAccountCount: 0,
});

export const forecastFixture = fixture("GET /api/forecast", {
  netWorth: [],
  surplus: [],
  savings: [],
  stocksAndShares: [],
  retirement: [],
  monthlyContributionsByScope: { netWorth: 0, retirement: 0, savings: 0, stocksAndShares: 0 },
});

export function yearBudgetFixture(year: number) {
  return fixture("GET /api/planner/budget/:year", {
    id: null,
    householdId: HOUSEHOLD_ID,
    year,
    purchaseBudget: 0,
    giftBudget: 0,
    createdAt: null,
    updatedAt: null,
  });
}

export const giftSettingsFixture = fixture("GET /api/gifts/settings", {
  mode: "synced",
  syncedDiscretionaryItemId: null,
});

export function giftStateFixture(year: number) {
  return fixture("GET /api/gifts/state", {
    mode: "synced",
    year,
    isReadOnly: false,
    budget: { annualBudget: 0, planned: 0, spent: 0, plannedOverBudgetBy: 0, spentOverBudgetBy: 0 },
    people: [],
    rolloverPending: false,
  });
}

const noneThisPeriod = { count: 0, total: 0 };
export const giftUpcomingFixture = fixture("GET /api/gifts/upcoming", {
  callouts: {
    thisMonth: noneThisPeriod,
    nextThreeMonths: noneThisPeriod,
    restOfYear: noneThisPeriod,
    dateless: noneThisPeriod,
  },
  groups: [],
});

export const giftQuickAddMatrixFixture = fixture("GET /api/gifts/config/quick-add-matrix", {
  people: [],
  events: [],
  allocations: [],
  budget: { annual: 0, currentPlanned: 0 },
});

// ─── Waterfall items ────────────────────────────────────────────────────────
// Builders for one item of each kind; pass the fields the test cares about.

type Item<K extends ApiRoute> = ApiResponse<K>;
type Overrides<V> = Partial<V> & { id: string; name: string };

const itemDefaults = {
  householdId: HOUSEHOLD_ID,
  notes: null,
  memberId: null,
  sortOrder: 0,
  lastReviewedAt: T,
  createdAt: T,
  updatedAt: T,
  amount: 0,
  lifecycleState: "active" as const,
  periods: [],
};

export function incomeSourceFixture(o: Overrides<Item<"POST /api/waterfall/income">>) {
  return fixture("POST /api/waterfall/income", {
    ...itemDefaults,
    subcategoryId: "sub-income-1",
    frequency: "monthly",
    incomeType: "salary",
    dueDate: T,
    ...o,
  });
}

export function committedItemFixture(o: Overrides<Item<"POST /api/waterfall/committed">>) {
  return fixture("POST /api/waterfall/committed", {
    ...itemDefaults,
    subcategoryId: "sub-committed-1",
    spendType: "monthly",
    dueDate: T,
    ...o,
  });
}

export function discretionaryItemFixture(
  o: Overrides<Item<"POST /api/waterfall/discretionary">>
) {
  return fixture("POST /api/waterfall/discretionary", {
    ...itemDefaults,
    subcategoryId: "sub-discretionary-1",
    spendType: "monthly",
    dueDate: null,
    isPlannerOwned: false,
    linkedAccountId: null,
    linkedAccount: null,
    ...o,
  });
}

export function reviewSessionFixture(
  o: Partial<Item<"POST /api/review-session">> = {}
): Item<"POST /api/review-session"> {
  return fixture("POST /api/review-session", {
    id: "review-1",
    householdId: HOUSEHOLD_ID,
    currentStep: 0,
    confirmedItems: {},
    updatedItems: {},
    startedAt: T,
    updatedAt: T,
    ...o,
  });
}
