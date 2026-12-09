/**
 * Centralized TanStack Query keys.
 *
 * Every query key and invalidation prefix used by the app lives here,
 * namespaced by domain. Hooks and components import from this module; they
 * never write a key array of their own (ESLint blocks array literals as
 * `queryKey` outside this file and tests).
 *
 * Keys are hierarchical so prefix invalidation works: `queryKeys.gifts.all`
 * matches every gifts key, `queryKeys.cashflow.projectionAll` every projection
 * whatever its query. When adding a key, extend an existing prefix rather than
 * starting a new root, unless the data really is independent.
 */

import type {
  AssetType,
  AccountType,
  CashflowProjectionQuery,
  CashflowShortfallQuery,
  ForecastHorizon,
} from "@finplan/shared";

/** The per-type list routes the review wizard reads. */
export type ReviewListType = "income" | "committed" | "yearly" | "discretionary" | "savings";

export const queryKeys = {
  waterfall: {
    /** Root prefix for all waterfall keys. */
    all: ["waterfall"] as const,
    summary: ["waterfall", "summary"] as const,
    financialSummary: ["waterfall", "financial-summary"] as const,
    history: (type: string, id: string) => ["waterfall", "history", type, id] as const,
    subcategories: (tier: string) => ["waterfall", "subcategories", tier] as const,
    tierItems: (tier: string) => ["waterfall", "tier-items", tier] as const,
    /** Prefix for every tier's item list. */
    tierItemsAll: ["waterfall", "tier-items"] as const,
    /** Raw per-type lists read by the review wizard. */
    reviewList: (type: ReviewListType) => ["waterfall", type] as const,
  },

  periods: {
    list: (itemType: string, itemId: string) => ["periods", itemType, itemId] as const,
  },

  cashflow: {
    /** Root prefix for all cashflow keys. */
    all: ["cashflow"] as const,
    projection: (q: CashflowProjectionQuery) => ["cashflow", "projection", q] as const,
    /** Prefix for invalidating every cashflow projection regardless of query. */
    projectionAll: ["cashflow", "projection"] as const,
    month: (year: number, month: number) => ["cashflow", "month", year, month] as const,
    /** Prefix for invalidating every cashflow month view. */
    monthAll: ["cashflow", "month"] as const,
    linkable: ["cashflow", "linkable-accounts"] as const,
    /** Prefix for invalidating every shortfall query regardless of window. */
    shortfall: ["cashflow", "shortfall"] as const,
    shortfallQuery: (q: CashflowShortfallQuery) => ["cashflow", "shortfall", q] as const,
  },

  forecast: {
    /** Root prefix — invalidating this refreshes every forecast horizon. */
    all: ["forecast"] as const,
    projections: (horizonYears: ForecastHorizon) => ["forecast", horizonYears] as const,
  },

  assets: {
    /** Root prefix for all asset/account keys. */
    all: ["assets"] as const,
    summary: ["assets", "summary"] as const,
    assetsPrefix: ["assets", "assets"] as const,
    accountsPrefix: ["assets", "accounts"] as const,
    assetsByType: (type: AssetType, includeDisposed = false) =>
      ["assets", "assets", type, includeDisposed ? "all" : "active"] as const,
    accountsByType: (type: AccountType, includeDisposed = false) =>
      ["assets", "accounts", type, includeDisposed ? "all" : "active"] as const,
    /** Full valuation history for one asset or account (nested under `all` so asset invalidation refreshes it). */
    balanceHistory: (kind: "asset" | "account", ownerId: string) =>
      ["assets", "balances", kind, ownerId] as const,
  },

  isaAllowance: ["isa-allowance"] as const,

  gifts: {
    all: ["gifts"] as const,
    state: (year: number) => ["gifts", "state", year] as const,
    statePrefix: ["gifts", "state"] as const,
    person: (id: string, year: number) => ["gifts", "person", id, year] as const,
    personPrefix: ["gifts", "person"] as const,
    /** Every year's detail for one person. */
    personAllYears: (id: string) => ["gifts", "person", id] as const,
    upcoming: (year: number) => ["gifts", "upcoming", year] as const,
    upcomingPrefix: ["gifts", "upcoming"] as const,
    years: ["gifts", "years"] as const,
    configPeople: (filter: string, year: number) =>
      ["gifts", "configPeople", filter, year] as const,
    configPeoplePrefix: ["gifts", "configPeople"] as const,
    configEvents: ["gifts", "configEvents"] as const,
    quickAddMatrix: (year: number) => ["gifts", "quickAddMatrix", year] as const,
    quickAddMatrixPrefix: ["gifts", "quickAddMatrix"] as const,
    settings: ["gifts", "settings"] as const,
  },

  planner: {
    all: ["planner"] as const,
    purchases: (year: number) => ["planner", "purchases", year] as const,
    purchasesPrefix: ["planner", "purchases"] as const,
    budget: (year: number) => ["planner", "budget", year] as const,
  },

  reviewSession: ["review-session"] as const,

  search: {
    all: ["search"] as const,
    results: (query: string) => ["search", query] as const,
  },

  settings: {
    settings: ["settings"] as const,
    snapshots: ["snapshots"] as const,
    snapshot: (id: string) => ["snapshots", id] as const,
    household: (id: string) => ["household", id] as const,
    householdsList: ["households"] as const,
    auditLog: (filters: unknown) => ["audit-log", filters] as const,
    securityActivity: ["security-activity"] as const,
  },

  subcategorySettings: {
    counts: (tier: string) => ["subcategory-counts", tier] as const,
    countsAll: ["subcategory-counts"] as const,
  },
} as const;
