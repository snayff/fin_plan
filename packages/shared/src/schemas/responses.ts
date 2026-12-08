/**
 * Response schemas: the wire shape of every API response.
 *
 * One schema per entity, as it travels over the wire. Their inferred types are
 * the only response types the frontend uses, and `apiContract` (api-contract.ts)
 * maps every route to one of them. They are checked three ways:
 *
 * 1. **Against the backend**: the backend journey tests parse every response
 *    body with its route's schema, so a route whose output drifts from its
 *    schema fails a test.
 * 2. **Against the frontend's test doubles**: the MSW fixtures are typed by
 *    these types and parsed with these schemas when a handler is built.
 * 3. **As allowlists**: every object schema is `.strict()`, so an unexpected
 *    field (a leaked `passwordHash`, an internal column) fails validation.
 *
 * Dates are ISO 8601 strings, not `Date` objects: JSON turns every `Date` into
 * a string. Calendar dates computed on the server (cashflow, ISA year) are
 * `YYYY-MM-DD` strings.
 *
 * Envelope: a successful body is the resource or result itself, never wrapped
 * in a key named after it (`GET /api/auth/me` returns the user, not
 * `{ user }`). Deletes and mutations with no result return 204 with no body.
 * Results that combine several values (a session: `{ user, accessToken }`)
 * are plain objects of those values.
 */

import { z } from "zod";
import {
  IncomeFrequencyEnum,
  IncomeTypeEnum,
  SpendTypeEnum,
  ItemLifecycleStateEnum,
  PeriodItemTypeEnum,
  WaterfallTierEnum,
} from "./waterfall.schemas";
import { assetTypeSchema, accountTypeSchema } from "./assets.schemas";
import { PurchasePriorityEnum, PurchaseStatusEnum } from "./planner.schemas";
import { GiftAllocationStatusEnum, GiftDateTypeEnum, GiftPlannerModeEnum } from "./gifts.schemas";
import { HouseholdRoleEnum } from "./household.schemas";
import { stalenessThresholdsSchema } from "./settings.schemas";

// ─── Shared primitives ──────────────────────────────────────────────────────

/** A `DateTime` (or `@db.Date`) column, serialised by JSON. */
const isoDatetime = z.string().datetime({ offset: true });

/** A calendar date computed on the server, `YYYY-MM-DD`. */
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// ─── Health ─────────────────────────────────────────────────────────────────

export const healthResponseSchema = z
  .object({ status: z.enum(["ok", "unavailable"]), timestamp: isoDatetime, uptime: z.number() })
  .strict();

// ─── User and session ───────────────────────────────────────────────────────
// Excludes passwordHash and every relation.

export const userPreferencesResponseSchema = z
  .object({
    currency: z.string(),
    dateFormat: z.string(),
    theme: z.string(),
    defaultInflationRate: z.number(),
  })
  .strict();

export const userResponseSchema = z
  .object({
    id: z.string(),
    email: z.string(),
    name: z.string(),
    activeHouseholdId: z.string().nullable(),
    createdAt: isoDatetime,
    updatedAt: isoDatetime,
    preferences: userPreferencesResponseSchema.nullable(),
  })
  .strict();

/**
 * Register, login and invite acceptance. The refresh token travels only in its
 * httpOnly cookie, never in the body.
 */
export const authSessionResponseSchema = z
  .object({
    user: userResponseSchema,
    accessToken: z.string(),
  })
  .strict();

/** A refreshed session: the new access token and the signed-in user. */
export const authRefreshResponseSchema = authSessionResponseSchema;

export const csrfTokenResponseSchema = z.object({ csrfToken: z.string() }).strict();

export type UserPreferencesResponse = z.infer<typeof userPreferencesResponseSchema>;
export type UserResponse = z.infer<typeof userResponseSchema>;
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;
export type AuthRefreshResponse = z.infer<typeof authRefreshResponseSchema>;
export type CsrfTokenResponse = z.infer<typeof csrfTokenResponseSchema>;

// ─── Household, members and invites ─────────────────────────────────────────

export const householdResponseSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    createdAt: isoDatetime,
    updatedAt: isoDatetime,
  })
  .strict();

/** A member profile: a household member, with or without a user account. */
export const memberResponseSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    userId: z.string().nullable(),
    name: z.string(),
    role: HouseholdRoleEnum,
    dateOfBirth: isoDatetime.nullable(),
    retirementYear: z.number().int().nullable(),
    joinedAt: isoDatetime,
    createdAt: isoDatetime,
    updatedAt: isoDatetime,
  })
  .strict();

/** A member profile with the account it belongs to, when it has one. */
export const memberWithUserResponseSchema = memberResponseSchema.extend({
  user: z.object({ id: z.string(), name: z.string(), email: z.string() }).strict().nullable(),
});

/** One of the caller's memberships, with the household it is in. */
export const membershipResponseSchema = memberResponseSchema.extend({
  household: householdResponseSchema.extend({
    _count: z.object({ memberProfiles: z.number().int() }).strict(),
  }),
});

/** A pending invite, as owners and admins see it. Never carries the token. */
export const pendingInviteResponseSchema = z
  .object({
    id: z.string(),
    email: z.string(),
    intendedRole: HouseholdRoleEnum.nullable(),
    expiresAt: isoDatetime,
    createdAt: isoDatetime,
  })
  .strict();

export const householdDetailResponseSchema = householdResponseSchema.extend({
  memberProfiles: z.array(memberWithUserResponseSchema),
  invites: z.array(pendingInviteResponseSchema),
});

export const inviteCreateResponseSchema = z
  .object({ token: z.string(), invitedEmail: z.string() })
  .strict();

/** What the invite link page may show before the invite is accepted. */
export const inviteDetailResponseSchema = z
  .object({
    householdId: z.string(),
    householdName: z.string(),
    emailRequired: z.boolean(),
    maskedInvitedEmail: z.string().nullable(),
  })
  .strict();

export type HouseholdResponse = z.infer<typeof householdResponseSchema>;
export type MemberResponse = z.infer<typeof memberResponseSchema>;
export type MemberWithUserResponse = z.infer<typeof memberWithUserResponseSchema>;
export type MembershipResponse = z.infer<typeof membershipResponseSchema>;
export type PendingInviteResponse = z.infer<typeof pendingInviteResponseSchema>;
export type HouseholdDetailResponse = z.infer<typeof householdDetailResponseSchema>;
export type InviteCreateResponse = z.infer<typeof inviteCreateResponseSchema>;
export type InviteDetailResponse = z.infer<typeof inviteDetailResponseSchema>;

// ─── Waterfall ──────────────────────────────────────────────────────────────

export const subcategoryResponseSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    tier: WaterfallTierEnum,
    name: z.string(),
    sortOrder: z.number().int(),
    isLocked: z.boolean(),
    isDefault: z.boolean(),
    lockedByPlanner: z.boolean(),
    createdAt: isoDatetime,
    updatedAt: isoDatetime,
  })
  .strict();

/** Item count per subcategory id. */
export const subcategoryCountsResponseSchema = z.record(z.string(), z.number().int());

export const periodResponseSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    itemType: PeriodItemTypeEnum,
    itemId: z.string(),
    startDate: isoDatetime,
    endDate: isoDatetime.nullable(),
    amount: z.number(),
    dueDate: isoDatetime.nullable(),
    createdAt: isoDatetime,
  })
  .strict();

// Each item row is the stored item; the item itself adds the current amount
// and lifecycle state (from its amount periods) and the periods.

const incomeSourceRowSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    subcategoryId: z.string(),
    name: z.string(),
    frequency: IncomeFrequencyEnum,
    incomeType: IncomeTypeEnum,
    dueDate: isoDatetime,
    memberId: z.string().nullable(),
    sortOrder: z.number().int(),
    lastReviewedAt: isoDatetime,
    createdAt: isoDatetime,
    updatedAt: isoDatetime,
    notes: z.string().nullable(),
  })
  .strict();

const committedItemRowSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    subcategoryId: z.string(),
    name: z.string(),
    spendType: SpendTypeEnum,
    notes: z.string().nullable(),
    memberId: z.string().nullable(),
    dueDate: isoDatetime,
    sortOrder: z.number().int(),
    lastReviewedAt: isoDatetime,
    createdAt: isoDatetime,
    updatedAt: isoDatetime,
  })
  .strict();

const discretionaryItemRowSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    subcategoryId: z.string(),
    name: z.string(),
    spendType: SpendTypeEnum,
    notes: z.string().nullable(),
    memberId: z.string().nullable(),
    dueDate: isoDatetime.nullable(),
    sortOrder: z.number().int(),
    lastReviewedAt: isoDatetime,
    isPlannerOwned: z.boolean(),
    linkedAccountId: z.string().nullable(),
    createdAt: isoDatetime,
    updatedAt: isoDatetime,
  })
  .strict();

const currentAmount = { amount: z.number(), lifecycleState: ItemLifecycleStateEnum };

export const incomeSourceResponseSchema = incomeSourceRowSchema.extend({
  ...currentAmount,
  periods: z.array(periodResponseSchema),
});

export const committedItemResponseSchema = committedItemRowSchema.extend({
  ...currentAmount,
  periods: z.array(periodResponseSchema),
});

export const discretionaryItemResponseSchema = discretionaryItemRowSchema.extend({
  ...currentAmount,
  periods: z.array(periodResponseSchema),
  linkedAccount: z
    .object({ id: z.string(), name: z.string(), type: accountTypeSchema })
    .strict()
    .nullable(),
});

export const waterfallHistoryResponseSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    itemType: z.string(),
    itemId: z.string(),
    value: z.number(),
    recordedAt: isoDatetime,
    createdAt: isoDatetime,
  })
  .strict();

// The summary's rows are items with their current amount, without periods.

export const subcategoryTotalResponseSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    sortOrder: z.number().int(),
    monthlyTotal: z.number(),
    oldestReviewedAt: isoDatetime.nullable(),
    itemCount: z.number().int(),
  })
  .strict();

const incomeSummaryRowSchema = incomeSourceRowSchema.extend(currentAmount);
const committedSummaryRowSchema = committedItemRowSchema.extend(currentAmount);
const discretionarySummaryRowSchema = discretionaryItemRowSchema.extend(currentAmount);

export const incomeByTypeResponseSchema = z
  .object({
    type: IncomeTypeEnum,
    label: z.string(),
    monthlyTotal: z.number(),
    sources: z.array(incomeSummaryRowSchema),
  })
  .strict();

export const waterfallSummaryResponseSchema = z
  .object({
    income: z
      .object({
        total: z.number(),
        byType: z.array(incomeByTypeResponseSchema),
        bySubcategory: z.array(subcategoryTotalResponseSchema),
        monthly: z.array(incomeSummaryRowSchema),
        nonMonthly: z.array(incomeSummaryRowSchema),
        oneOff: z.array(incomeSummaryRowSchema),
      })
      .strict(),
    committed: z
      .object({
        monthlyTotal: z.number(),
        monthlyAvg12: z.number(),
        bySubcategory: z.array(subcategoryTotalResponseSchema),
        bills: z.array(committedSummaryRowSchema),
        nonMonthlyBills: z.array(committedSummaryRowSchema),
      })
      .strict(),
    discretionary: z
      .object({
        total: z.number(),
        bySubcategory: z.array(subcategoryTotalResponseSchema),
        categories: z.array(discretionarySummaryRowSchema.extend({ monthlyBudget: z.number() })),
        savings: z
          .object({
            total: z.number(),
            allocations: z.array(
              discretionarySummaryRowSchema.extend({ monthlyAmount: z.number() })
            ),
          })
          .strict(),
      })
      .strict(),
    surplus: z.object({ amount: z.number(), percentOfIncome: z.number() }).strict(),
  })
  .strict();

const sparklinePointResponseSchema = z.object({ date: z.string(), value: z.number() }).strict();

export const financialSummaryResponseSchema = z
  .object({
    current: z
      .object({
        netWorth: z.number().nullable(),
        income: z.number(),
        committed: z.number(),
        discretionary: z.number(),
        surplus: z.number(),
      })
      .strict(),
    sparklines: z
      .object({
        netWorth: z.array(sparklinePointResponseSchema),
        income: z.array(sparklinePointResponseSchema),
        committed: z.array(sparklinePointResponseSchema),
        discretionary: z.array(sparklinePointResponseSchema),
        surplus: z.array(sparklinePointResponseSchema),
      })
      .strict(),
  })
  .strict();

export type SubcategoryRow = z.infer<typeof subcategoryResponseSchema>;
export type PeriodRow = z.infer<typeof periodResponseSchema>;
export type IncomeSourceResponse = z.infer<typeof incomeSourceResponseSchema>;
export type CommittedItemResponse = z.infer<typeof committedItemResponseSchema>;
export type DiscretionaryItemResponse = z.infer<typeof discretionaryItemResponseSchema>;
export type WaterfallHistoryResponse = z.infer<typeof waterfallHistoryResponseSchema>;
export type SubcategoryTotal = z.infer<typeof subcategoryTotalResponseSchema>;
export type IncomeSourceRow = z.infer<typeof incomeSummaryRowSchema>;
export type CommittedBillRow = z.infer<typeof committedSummaryRowSchema>;
export type IncomeByType = z.infer<typeof incomeByTypeResponseSchema>;
export type WaterfallSummary = z.infer<typeof waterfallSummaryResponseSchema>;
export type FinancialSummary = z.infer<typeof financialSummaryResponseSchema>;
export type SparklinePoint = z.infer<typeof sparklinePointResponseSchema>;

// ─── Errors and legacy envelopes ─────────────────────────────────────────────

export const errorResponseSchema = z
  .object({
    error: z
      .object({
        code: z.string(),
        message: z.string(),
        statusCode: z.number().optional(),
        /** Validation errors: one entry per invalid field. */
        details: z.array(z.object({ field: z.string(), message: z.string() }).strict()).optional(),
      })
      .strict(),
  })
  .strict();

/** Only the session-list routes, due for removal, still return a message. */
export const messageResponseSchema = z.object({ message: z.string() }).strict();

export const sessionListResponseSchema = z
  .object({
    sessions: z.array(
      z
        .object({
          id: z.string(),
          familyId: z.string(),
          ipAddress: z.string().nullable(),
          userAgent: z.string().nullable(),
          lastUsedAt: isoDatetime.nullable(),
          createdAt: isoDatetime,
        })
        .strict()
    ),
  })
  .strict();

export type ErrorResponse = z.infer<typeof errorResponseSchema>;
export type MessageResponse = z.infer<typeof messageResponseSchema>;

// ─── Assets and accounts ────────────────────────────────────────────────────
// The row is the stored asset or account (create, update and confirm return
// it); the list item adds its balance history and the figures derived from it.

const balanceFields = {
  id: z.string(),
  value: z.number(),
  date: isoDatetime,
  note: z.string().nullable(),
  createdAt: isoDatetime,
};

export const assetBalanceResponseSchema = z
  .object({ ...balanceFields, assetId: z.string() })
  .strict();
export const accountBalanceResponseSchema = z
  .object({ ...balanceFields, accountId: z.string() })
  .strict();

export const assetResponseSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    memberId: z.string().nullable(),
    name: z.string(),
    type: assetTypeSchema,
    growthRatePct: z.number().nullable(),
    lastReviewedAt: isoDatetime.nullable(),
    disposedAt: isoDatetime.nullable(),
    disposalAccountId: z.string().nullable(),
    createdAt: isoDatetime,
    updatedAt: isoDatetime,
  })
  .strict();

export const assetItemResponseSchema = assetResponseSchema.extend({
  balances: z.array(assetBalanceResponseSchema),
  currentBalance: z.number(),
  currentBalanceDate: isoDatetime.nullable(),
});

export const accountResponseSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    memberId: z.string().nullable(),
    name: z.string(),
    type: accountTypeSchema,
    growthRatePct: z.number().nullable(),
    monthlyContributionLimit: z.number().nullable(),
    isISA: z.boolean(),
    isaYearContribution: z.number().nullable(),
    isCashflowLinked: z.boolean(),
    lastReviewedAt: isoDatetime.nullable(),
    disposedAt: isoDatetime.nullable(),
    disposalAccountId: z.string().nullable(),
    createdAt: isoDatetime,
    updatedAt: isoDatetime,
  })
  .strict();

export const linkedContributionItemResponseSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    spendType: SpendTypeEnum,
    amount: z.number(),
    lumpSumExceedsCap: z.boolean(),
  })
  .strict();

export const accountItemResponseSchema = accountResponseSchema.extend({
  balances: z.array(accountBalanceResponseSchema),
  linkedItems: z.array(linkedContributionItemResponseSchema),
  currentBalance: z.number(),
  currentBalanceDate: isoDatetime.nullable(),
  monthlyContribution: z.number(),
  spareMonthly: z.number().nullable(),
  isOverCap: z.boolean(),
  hasSpareCapacityNudge: z.boolean(),
  higherRateTarget: z
    .object({ id: z.string(), name: z.string(), growthRatePct: z.number() })
    .strict()
    .nullable(),
  effectiveGrowthRatePct: z.number().nullable(),
});

export const assetsSummaryResponseSchema = z
  .object({
    assetTotals: z.record(assetTypeSchema, z.number()),
    accountTotals: z.record(accountTypeSchema, z.number()),
    grandTotal: z.number(),
  })
  .strict();

export const isaAllowanceResponseSchema = z
  .object({
    taxYearStart: calendarDate,
    taxYearEnd: calendarDate,
    daysRemaining: z.number().int(),
    annualLimit: z.number(),
    byMember: z.array(
      z
        .object({
          memberId: z.string(),
          name: z.string(),
          used: z.number(),
          forecast: z.number(),
          forecastedYearTotal: z.number(),
          monthlyPlanned: z.number(),
          estimatedFlag: z.boolean(),
        })
        .strict()
    ),
    memberlessIsaCount: z.number().int(),
  })
  .strict();

export type AssetBalanceResponse = z.infer<typeof assetBalanceResponseSchema>;
export type AccountBalanceResponse = z.infer<typeof accountBalanceResponseSchema>;
export type BalanceEntryResponse = AssetBalanceResponse | AccountBalanceResponse;
export type AssetResponse = z.infer<typeof assetResponseSchema>;
export type AssetItem = z.infer<typeof assetItemResponseSchema>;
export type AccountResponse = z.infer<typeof accountResponseSchema>;
export type LinkedContributionItem = z.infer<typeof linkedContributionItemResponseSchema>;
export type AccountItem = z.infer<typeof accountItemResponseSchema>;
export type AssetsSummary = z.infer<typeof assetsSummaryResponseSchema>;
export type IsaAllowanceSummary = z.infer<typeof isaAllowanceResponseSchema>;
export type IsaMemberPosition = IsaAllowanceSummary["byMember"][number];

// ─── Planner ────────────────────────────────────────────────────────────────

export const purchaseItemResponseSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    yearAdded: z.number().int(),
    name: z.string(),
    estimatedCost: z.number(),
    priority: PurchasePriorityEnum,
    scheduledThisYear: z.boolean(),
    fundingSources: z.array(z.string()),
    fundingAccountId: z.string().nullable(),
    status: PurchaseStatusEnum,
    reason: z.string().nullable(),
    comment: z.string().nullable(),
    addedAt: isoDatetime,
    createdAt: isoDatetime,
    updatedAt: isoDatetime,
  })
  .strict();

/**
 * A year's planner budget. Before one is saved the server answers with the
 * defaults, and `id`, `createdAt` and `updatedAt` are null.
 */
export const yearBudgetResponseSchema = z
  .object({
    id: z.string().nullable(),
    householdId: z.string(),
    year: z.number().int(),
    purchaseBudget: z.number(),
    giftBudget: z.number(),
    createdAt: isoDatetime.nullable(),
    updatedAt: isoDatetime.nullable(),
  })
  .strict();

export type PurchaseItemResponse = z.infer<typeof purchaseItemResponseSchema>;
export type YearBudgetResponse = z.infer<typeof yearBudgetResponseSchema>;

// ─── Settings ───────────────────────────────────────────────────────────────

export const householdSettingsResponseSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    surplusBenchmarkPct: z.number(),
    isaAnnualLimit: z.number(),
    stalenessThresholds: stalenessThresholdsSchema.strict(),
    currentRatePct: z.number(),
    savingsRatePct: z.number(),
    investmentRatePct: z.number(),
    pensionRatePct: z.number(),
    inflationRatePct: z.number(),
    showPence: z.boolean(),
    waterfallTipDismissed: z.boolean(),
    propertyRatePct: z.number(),
    vehicleRatePct: z.number(),
    otherAssetRatePct: z.number(),
    createdAt: isoDatetime,
    updatedAt: isoDatetime,
  })
  .strict();

export type HouseholdSettingsResponse = z.infer<typeof householdSettingsResponseSchema>;

// ─── Snapshots ──────────────────────────────────────────────────────────────
// The list carries no `data`. The blob is the waterfall summary at the time
// the snapshot was taken, so it keeps whatever shape the summary had then: it
// is not validated field by field.

export const snapshotListItemResponseSchema = z
  .object({ id: z.string(), name: z.string(), isAuto: z.boolean(), createdAt: isoDatetime })
  .strict();

export const snapshotDetailResponseSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    name: z.string(),
    isAuto: z.boolean(),
    data: z.record(z.unknown()),
    // The summary totals, kept beside the payload for the sparklines. Null
    // where a snapshot taken before they were stored lacked the figure.
    income: z.number().nullable(),
    committed: z.number().nullable(),
    discretionary: z.number().nullable(),
    surplus: z.number().nullable(),
    assetsTotal: z.number().nullable(),
    createdAt: isoDatetime,
  })
  .strict();

export type SnapshotListItemResponse = z.infer<typeof snapshotListItemResponseSchema>;
export type SnapshotDetailResponse = z.infer<typeof snapshotDetailResponseSchema>;

// ─── Review session ─────────────────────────────────────────────────────────

export const reviewSessionResponseSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    currentStep: z.number().int(),
    confirmedItems: z.record(z.array(z.string())),
    updatedItems: z.record(z.object({ from: z.number(), to: z.number() }).strict()),
    startedAt: isoDatetime,
    updatedAt: isoDatetime,
  })
  .strict();

export type ReviewSessionResponse = z.infer<typeof reviewSessionResponseSchema>;

// ─── Cashflow ───────────────────────────────────────────────────────────────

const balancePoint = z.object({ value: z.number(), day: z.number().int() }).strict();
const datedBalance = z.object({ value: z.number(), date: calendarDate }).strict();

export const linkableAccountResponseSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    type: z.enum(["Current", "Savings"]),
    isCashflowLinked: z.boolean(),
    latestBalance: z.number().nullable(),
    latestBalanceDate: calendarDate.nullable(),
  })
  .strict();

/** The result of changing whether an account counts towards cashflow. */
export const linkedAccountUpdateResponseSchema = linkableAccountResponseSchema.pick({
  id: true,
  name: true,
  type: true,
  isCashflowLinked: true,
});

export const cashflowProjectionMonthResponseSchema = z
  .object({
    year: z.number().int(),
    month: z.number().int(),
    netChange: z.number(),
    openingBalance: z.number(),
    closingBalance: z.number(),
    dipBelowZero: z.boolean(),
    /** Day of the month with the lowest balance. */
    tightestPoint: balancePoint,
  })
  .strict();

export const cashflowProjectionResponseSchema = z
  .object({
    startingBalance: z.number(),
    latestKnownBalance: z.number(),
    windowStart: z.object({ year: z.number().int(), month: z.number().int() }).strict(),
    months: z.array(cashflowProjectionMonthResponseSchema),
    projectedEndBalance: z.number(),
    tightestDip: datedBalance,
    avgMonthlySurplus: z.number(),
    oldestLinkedBalanceDate: calendarDate.nullable(),
    youngestLinkedBalanceDate: calendarDate.nullable(),
    linkedAccountCount: z.number().int(),
  })
  .strict();

export const CashflowEventItemTypeEnum = z.enum([
  "income_source",
  "committed_item",
  "discretionary_item",
  "asset_liquidation",
  "account_liquidation",
]);

export const cashflowEventResponseSchema = z
  .object({
    date: calendarDate,
    label: z.string(),
    /** Signed: income and liquidations positive, spending negative. */
    amount: z.number(),
    itemType: CashflowEventItemTypeEnum,
    runningBalanceAfter: z.number(),
  })
  .strict();

export const cashflowMonthDetailResponseSchema = z
  .object({
    year: z.number().int(),
    month: z.number().int(),
    startingBalance: z.number(),
    endBalance: z.number(),
    netChange: z.number(),
    tightestPoint: balancePoint,
    amortisedDailyDiscretionary: z.number(),
    monthlyDiscretionaryTotal: z.number(),
    dailyTrace: z.array(z.object({ day: z.number().int(), balance: z.number() }).strict()),
    events: z.array(cashflowEventResponseSchema),
  })
  .strict();

export const ShortfallTierKeyEnum = z.enum(["committed", "discretionary"]);

export const shortfallItemResponseSchema = z
  .object({
    itemType: z.enum(["committed_item", "discretionary_item"]),
    itemId: z.string(),
    itemName: z.string(),
    tierKey: ShortfallTierKeyEnum,
    dueDate: calendarDate,
    /** The outflow that was not covered, positive. */
    amount: z.number(),
  })
  .strict();

export const cashflowShortfallResponseSchema = z
  .object({
    /** Sorted by due date, then item name. */
    items: z.array(shortfallItemResponseSchema),
    balanceToday: z.number(),
    lowest: datedBalance,
    linkedAccountCount: z.number().int(),
  })
  .strict();

export type LinkableAccountRow = z.infer<typeof linkableAccountResponseSchema>;
export type LinkedAccountUpdate = z.infer<typeof linkedAccountUpdateResponseSchema>;
export type CashflowProjectionMonth = z.infer<typeof cashflowProjectionMonthResponseSchema>;
export type CashflowProjection = z.infer<typeof cashflowProjectionResponseSchema>;
export type CashflowEventItemType = z.infer<typeof CashflowEventItemTypeEnum>;
export type CashflowEvent = z.infer<typeof cashflowEventResponseSchema>;
export type CashflowMonthDetail = z.infer<typeof cashflowMonthDetailResponseSchema>;
export type ShortfallTierKey = z.infer<typeof ShortfallTierKeyEnum>;
export type ShortfallItem = z.infer<typeof shortfallItemResponseSchema>;
export type CashflowShortfall = z.infer<typeof cashflowShortfallResponseSchema>;

// ─── Gifts ──────────────────────────────────────────────────────────────────

export const giftPlannerSettingsResponseSchema = z
  .object({ mode: GiftPlannerModeEnum, syncedDiscretionaryItemId: z.string().nullable() })
  .strict();

export const giftBudgetSummaryResponseSchema = z
  .object({
    annualBudget: z.number(),
    planned: z.number(),
    spent: z.number(),
    /** 0 when not over. */
    plannedOverBudgetBy: z.number(),
    /** 0 when not over. */
    spentOverBudgetBy: z.number(),
  })
  .strict();

export const giftPersonRowResponseSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    notes: z.string().nullable(),
    sortOrder: z.number().int(),
    isHouseholdMember: z.boolean(),
    plannedCount: z.number().int(),
    boughtCount: z.number().int(),
    plannedTotal: z.number(),
    spentTotal: z.number(),
    hasOverspend: z.boolean(),
  })
  .strict();

export const giftPlannerStateResponseSchema = z
  .object({
    mode: GiftPlannerModeEnum,
    year: z.number().int(),
    isReadOnly: z.boolean(),
    budget: giftBudgetSummaryResponseSchema,
    people: z.array(giftPersonRowResponseSchema),
    rolloverPending: z.boolean(),
  })
  .strict();

/** A person's allocation for one event; `id` is null until one is saved. */
export const giftAllocationRowResponseSchema = z
  .object({
    id: z.string().nullable(),
    giftPersonId: z.string(),
    giftEventId: z.string(),
    eventName: z.string(),
    eventDateType: GiftDateTypeEnum,
    eventIsLocked: z.boolean(),
    year: z.number().int(),
    planned: z.number(),
    spent: z.number().nullable(),
    status: GiftAllocationStatusEnum,
    notes: z.string().nullable(),
    dateMonth: z.number().int().nullable(),
    dateDay: z.number().int().nullable(),
    resolvedMonth: z.number().int().nullable(),
    resolvedDay: z.number().int().nullable(),
  })
  .strict();

export const giftPersonDetailResponseSchema = z
  .object({
    person: giftPersonRowResponseSchema,
    allocations: z.array(giftAllocationRowResponseSchema),
  })
  .strict();

const countAndTotal = z.object({ count: z.number().int(), total: z.number() }).strict();

export const giftUpcomingResponseSchema = z
  .object({
    callouts: z
      .object({
        thisMonth: countAndTotal,
        nextThreeMonths: countAndTotal,
        restOfYear: countAndTotal,
        dateless: countAndTotal,
      })
      .strict(),
    groups: z.array(
      z
        .object({
          /** 1–12; 0 is the dateless group. */
          month: z.number().int(),
          rows: z.array(
            z
              .object({
                eventId: z.string(),
                eventName: z.string(),
                eventDateType: GiftDateTypeEnum,
                day: z.number().int().nullable(),
                month: z.number().int().nullable(),
                recipients: z.array(
                  z
                    .object({
                      personId: z.string(),
                      personName: z.string(),
                      planned: z.number(),
                      spent: z.number().nullable(),
                    })
                    .strict()
                ),
                plannedTotal: z.number(),
                spentTotal: z.number().nullable(),
              })
              .strict()
          ),
        })
        .strict()
    ),
  })
  .strict();

export const giftPersonResponseSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    name: z.string(),
    notes: z.string().nullable(),
    sortOrder: z.number().int(),
    memberId: z.string().nullable(),
    createdAt: isoDatetime,
    updatedAt: isoDatetime,
  })
  .strict();

export const giftEventResponseSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    name: z.string(),
    dateType: GiftDateTypeEnum,
    dateMonth: z.number().int().nullable(),
    dateDay: z.number().int().nullable(),
    isLocked: z.boolean(),
    sortOrder: z.number().int(),
    createdAt: isoDatetime,
    updatedAt: isoDatetime,
  })
  .strict();

export const giftConfigPersonResponseSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    notes: z.string().nullable(),
    sortOrder: z.number().int(),
    memberId: z.string().nullable(),
    plannedCount: z.number().int(),
    boughtCount: z.number().int(),
  })
  .strict();

export const giftQuickAddMatrixResponseSchema = z
  .object({
    people: z.array(
      z.object({ id: z.string(), name: z.string(), memberId: z.string().nullable() }).strict()
    ),
    events: z.array(z.object({ id: z.string(), name: z.string() }).strict()),
    allocations: z.array(
      z.object({ personId: z.string(), eventId: z.string(), planned: z.number() }).strict()
    ),
    budget: z.object({ annual: z.number(), currentPlanned: z.number() }).strict(),
  })
  .strict();

export const giftAllocationResponseSchema = z
  .object({
    id: z.string(),
    householdId: z.string(),
    giftPersonId: z.string(),
    giftEventId: z.string(),
    year: z.number().int(),
    planned: z.number(),
    spent: z.number().nullable(),
    status: GiftAllocationStatusEnum,
    notes: z.string().nullable(),
    dateMonth: z.number().int().nullable(),
    dateDay: z.number().int().nullable(),
    createdAt: isoDatetime,
    updatedAt: isoDatetime,
  })
  .strict();

export const giftBulkAllocationResponseSchema = z.object({ count: z.number().int() }).strict();

export const giftBudgetSetResponseSchema = z.object({ annualBudget: z.number() }).strict();

export type GiftPlannerSettingsResponse = z.infer<typeof giftPlannerSettingsResponseSchema>;
export type GiftBudgetSummary = z.infer<typeof giftBudgetSummaryResponseSchema>;
export type GiftPersonRow = z.infer<typeof giftPersonRowResponseSchema>;
export type GiftPlannerStateResponse = z.infer<typeof giftPlannerStateResponseSchema>;
export type GiftAllocationRow = z.infer<typeof giftAllocationRowResponseSchema>;
export type GiftPersonDetailResponse = z.infer<typeof giftPersonDetailResponseSchema>;
export type GiftUpcomingResponse = z.infer<typeof giftUpcomingResponseSchema>;
export type GiftPersonResponse = z.infer<typeof giftPersonResponseSchema>;
export type GiftEventResponse = z.infer<typeof giftEventResponseSchema>;
export type GiftConfigPersonResponse = z.infer<typeof giftConfigPersonResponseSchema>;
export type GiftQuickAddMatrixResponse = z.infer<typeof giftQuickAddMatrixResponseSchema>;
export type GiftAllocationResponse = z.infer<typeof giftAllocationResponseSchema>;
export type GiftBulkAllocationResponse = z.infer<typeof giftBulkAllocationResponseSchema>;
export type GiftBudgetSetResponse = z.infer<typeof giftBudgetSetResponseSchema>;

// ─── Export and import ──────────────────────────────────────────────────────

export const importValidationResponseSchema = z
  .object({ valid: z.boolean(), errors: z.array(z.string()).optional() })
  .strict();

export type ImportValidationResponse = z.infer<typeof importValidationResponseSchema>;
