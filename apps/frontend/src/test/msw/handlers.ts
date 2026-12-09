// apps/frontend/src/test/msw/handlers.ts
//
// Default MSW handlers: the read routes of the current API, answering for one
// established household that has no data yet. Every body is validated against
// the shared API contract (see ./contract.ts). Writes have no default: a test
// that triggers one declares it with `server.use(mockRoute(...))`, and any
// request without a handler fails the test (see setup.ts).
import type { WaterfallTier } from "@finplan/shared";
import { mockRoute } from "./contract";
import * as f from "./fixtures";

function yearOf(request: Request): number {
  const year = Number(new URL(request.url).searchParams.get("year"));
  return Number.isInteger(year) && year > 0 ? year : new Date().getFullYear();
}

export const handlers = [
  // Auth
  mockRoute("GET /api/auth/csrf-token", { csrfToken: "test-csrf-token" }),
  mockRoute("GET /api/auth/me", f.userFixture),
  mockRoute("POST /api/auth/refresh", { accessToken: "new-access-token", user: f.userFixture }),
  mockRoute("POST /api/auth/logout", undefined),
  mockRoute("GET /api/auth/invite/:token", f.inviteDetailFixture),

  // Households and settings
  mockRoute("GET /api/households", f.membershipsFixture),
  mockRoute("GET /api/households/:id", f.householdDetailFixture),
  mockRoute("GET /api/households/:id/member-profiles", [f.memberWithUserFixture]),
  mockRoute("GET /api/settings", f.settingsFixture),

  // Waterfall
  mockRoute("GET /api/waterfall", f.emptyWaterfallFixture),
  mockRoute("GET /api/waterfall/financial-summary", f.financialSummaryFixture),
  mockRoute("GET /api/waterfall/income", []),
  mockRoute("GET /api/waterfall/committed", []),
  mockRoute("GET /api/waterfall/yearly", []),
  mockRoute("GET /api/waterfall/discretionary", []),
  mockRoute("GET /api/waterfall/savings", []),
  mockRoute("GET /api/waterfall/history/:type/:id", []),
  mockRoute("GET /api/waterfall/periods/:itemType/:itemId", []),
  mockRoute("GET /api/waterfall/subcategories/:tier/counts", {}),
  mockRoute("GET /api/waterfall/subcategories/:tier", ({ params }) =>
    f.subcategoriesFixture(params.tier as WaterfallTier)
  ),

  // Assets
  mockRoute("GET /api/assets/summary", f.assetsSummaryFixture),
  mockRoute("GET /api/assets/assets/:type", []),
  mockRoute("GET /api/assets/assets/:id/balances", []),
  mockRoute("GET /api/assets/accounts/isa-allowance", f.isaAllowanceFixture),
  mockRoute("GET /api/assets/accounts/:type", []),
  mockRoute("GET /api/assets/accounts/:id/balances", []),

  // Cashflow and forecast
  mockRoute("GET /api/cashflow/projection", f.cashflowProjectionFixture),
  mockRoute("GET /api/cashflow/month", f.cashflowMonthFixture),
  mockRoute("GET /api/cashflow/shortfall", f.cashflowShortfallFixture),
  mockRoute("GET /api/cashflow/linkable-accounts", []),
  mockRoute("GET /api/forecast", f.forecastFixture),

  // Planner and gifts
  mockRoute("GET /api/planner/purchases", []),
  mockRoute("GET /api/planner/budget/:year", ({ params }) =>
    f.yearBudgetFixture(Number(params.year))
  ),
  mockRoute("GET /api/gifts/settings", f.giftSettingsFixture),
  mockRoute("GET /api/gifts/state", ({ request }) => f.giftStateFixture(yearOf(request))),
  mockRoute("GET /api/gifts/upcoming", f.giftUpcomingFixture),
  mockRoute("GET /api/gifts/years", [new Date().getFullYear()]),
  mockRoute("GET /api/gifts/config/people", []),
  mockRoute("GET /api/gifts/config/events", []),
  mockRoute("GET /api/gifts/config/quick-add-matrix", f.giftQuickAddMatrixFixture),

  // Snapshots, review, search and activity
  mockRoute("GET /api/snapshots", []),
  mockRoute("GET /api/review-session", null),
  mockRoute("GET /api/search", { results: [] }),
  mockRoute("GET /api/audit-log", { entries: [], nextCursor: null }),
  mockRoute("GET /api/security-activity", { entries: [], nextCursor: null }),
];
