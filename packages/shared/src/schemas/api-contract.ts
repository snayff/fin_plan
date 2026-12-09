/**
 * The API contract: every route, keyed `"METHOD /path/:param"` exactly as the
 * backend registers it, mapped to the schema of its success body. `noContent`
 * marks a route that answers 204 with no body.
 *
 * - The backend journey tests parse every response through this map, and a
 *   test fails if a registered route has no entry or an entry has no route.
 * - The frontend's MSW handlers are built from it, so a fixture that does not
 *   match its route's schema fails when the handler is created.
 *
 * Error bodies (4xx/5xx) always match `errorResponseSchema`.
 */

import { z } from "zod";
import {
  accountBalanceResponseSchema,
  accountItemResponseSchema,
  accountResponseSchema,
  assetBalanceResponseSchema,
  assetItemResponseSchema,
  assetResponseSchema,
  assetsSummaryResponseSchema,
  authRefreshResponseSchema,
  authSessionResponseSchema,
  cashflowMonthDetailResponseSchema,
  cashflowProjectionResponseSchema,
  cashflowShortfallResponseSchema,
  committedItemResponseSchema,
  csrfTokenResponseSchema,
  discretionaryItemResponseSchema,
  financialSummaryResponseSchema,
  giftAllocationResponseSchema,
  giftBudgetSetResponseSchema,
  giftBulkAllocationResponseSchema,
  giftConfigPersonResponseSchema,
  giftEventResponseSchema,
  giftPersonDetailResponseSchema,
  giftPersonResponseSchema,
  giftPlannerSettingsResponseSchema,
  giftPlannerStateResponseSchema,
  giftQuickAddMatrixResponseSchema,
  giftUpcomingResponseSchema,
  healthResponseSchema,
  householdDetailResponseSchema,
  householdResponseSchema,
  householdSettingsResponseSchema,
  importValidationResponseSchema,
  incomeSourceResponseSchema,
  inviteCreateResponseSchema,
  inviteDetailResponseSchema,
  isaAllowanceResponseSchema,
  linkableAccountResponseSchema,
  linkedAccountUpdateResponseSchema,
  memberResponseSchema,
  memberWithUserResponseSchema,
  membershipResponseSchema,
  messageResponseSchema,
  periodResponseSchema,
  purchaseItemResponseSchema,
  reviewSessionResponseSchema,
  sessionListResponseSchema,
  snapshotDetailResponseSchema,
  snapshotListItemResponseSchema,
  subcategoryCountsResponseSchema,
  subcategoryResponseSchema,
  userResponseSchema,
  waterfallHistoryResponseSchema,
  waterfallSummaryResponseSchema,
  yearBudgetResponseSchema,
} from "./responses";
import { AuditLogResponseSchema, SecurityActivityResponseSchema } from "./audit.schemas";
import { ForecastProjectionSchema } from "./forecast.schemas";
import { SearchResponseSchema } from "./search.schemas";
import { householdExportSchema, importResultSchema } from "./export-import.schemas";

/** A route that answers 204 with no body. */
export const noContent = z.undefined();

const list = <T extends z.ZodTypeAny>(item: T) => z.array(item);

export const apiContract = {
  "GET /health": healthResponseSchema,

  // ── Auth ────────────────────────────────────────────────────────────────
  "GET /api/auth/csrf-token": csrfTokenResponseSchema,
  "POST /api/auth/register": authSessionResponseSchema,
  "POST /api/auth/login": authSessionResponseSchema,
  // 204 when there is no refresh cookie (a signed-out visit).
  "POST /api/auth/refresh": authRefreshResponseSchema.or(noContent),
  "POST /api/auth/logout": noContent,
  "GET /api/auth/me": userResponseSchema,
  "PATCH /api/auth/me": userResponseSchema,
  "POST /api/auth/change-password": noContent,
  "POST /api/auth/forgot-password": noContent,
  "POST /api/auth/reset-password": noContent,
  "GET /api/auth/sessions": sessionListResponseSchema,
  "DELETE /api/auth/sessions": messageResponseSchema,
  "DELETE /api/auth/sessions/:familyId": messageResponseSchema,

  // ── Invites ─────────────────────────────────────────────────────────────
  "GET /api/auth/invite/:token": inviteDetailResponseSchema,
  "POST /api/auth/invite/:token/accept": authSessionResponseSchema,
  "POST /api/auth/invite/:token/join": householdResponseSchema,

  // ── Households and members ──────────────────────────────────────────────
  "GET /api/households": list(membershipResponseSchema),
  "POST /api/households": householdResponseSchema,
  "GET /api/households/:id": householdDetailResponseSchema,
  "PATCH /api/households/:id": householdResponseSchema,
  "DELETE /api/households/:id": noContent,
  "POST /api/households/:id/switch": noContent,
  "DELETE /api/households/:id/leave": noContent,
  "POST /api/households/:id/invite": inviteCreateResponseSchema,
  "DELETE /api/households/:id/invites/:inviteId": noContent,
  "DELETE /api/households/:id/members/:memberId": noContent,
  "PATCH /api/households/:householdId/members/:userId/role": memberResponseSchema,
  "GET /api/households/:id/member-profiles": list(memberWithUserResponseSchema),
  "POST /api/households/:id/member-profiles": memberResponseSchema,
  "PATCH /api/households/:id/member-profiles/:memberId": memberResponseSchema,
  "DELETE /api/households/:id/member-profiles/:memberId": noContent,

  // ── Export and import ───────────────────────────────────────────────────
  "GET /api/households/export": householdExportSchema,
  "POST /api/households/validate-import": importValidationResponseSchema,
  "POST /api/households/import": importResultSchema,
  "POST /api/households/import/restore/:backupId": importResultSchema,

  // ── Settings ────────────────────────────────────────────────────────────
  "GET /api/settings": householdSettingsResponseSchema,
  "PATCH /api/settings": householdSettingsResponseSchema,

  // ── Waterfall ───────────────────────────────────────────────────────────
  "GET /api/waterfall": waterfallSummaryResponseSchema,
  "GET /api/waterfall/financial-summary": financialSummaryResponseSchema,
  "GET /api/waterfall/income": list(incomeSourceResponseSchema),
  "POST /api/waterfall/income": incomeSourceResponseSchema,
  "PATCH /api/waterfall/income/:id": incomeSourceResponseSchema,
  "DELETE /api/waterfall/income/:id": noContent,
  "POST /api/waterfall/income/:id/confirm": incomeSourceResponseSchema,
  "GET /api/waterfall/committed": list(committedItemResponseSchema),
  "POST /api/waterfall/committed": committedItemResponseSchema,
  "PATCH /api/waterfall/committed/:id": committedItemResponseSchema,
  "DELETE /api/waterfall/committed/:id": noContent,
  "POST /api/waterfall/committed/:id/confirm": committedItemResponseSchema,
  "GET /api/waterfall/yearly": list(committedItemResponseSchema),
  "POST /api/waterfall/yearly": committedItemResponseSchema,
  "PATCH /api/waterfall/yearly/:id": committedItemResponseSchema,
  "DELETE /api/waterfall/yearly/:id": noContent,
  "POST /api/waterfall/yearly/:id/confirm": committedItemResponseSchema,
  "GET /api/waterfall/discretionary": list(discretionaryItemResponseSchema),
  "POST /api/waterfall/discretionary": discretionaryItemResponseSchema,
  "PATCH /api/waterfall/discretionary/:id": discretionaryItemResponseSchema,
  "DELETE /api/waterfall/discretionary/:id": noContent,
  "POST /api/waterfall/discretionary/:id/confirm": discretionaryItemResponseSchema,
  "GET /api/waterfall/savings": list(discretionaryItemResponseSchema),
  "POST /api/waterfall/savings": discretionaryItemResponseSchema,
  "PATCH /api/waterfall/savings/:id": discretionaryItemResponseSchema,
  "DELETE /api/waterfall/savings/:id": noContent,
  "POST /api/waterfall/savings/:id/confirm": discretionaryItemResponseSchema,
  "POST /api/waterfall/confirm-batch": noContent,
  "DELETE /api/waterfall/all": noContent,
  "GET /api/waterfall/history/:type/:id": list(waterfallHistoryResponseSchema),
  "GET /api/waterfall/periods/:itemType/:itemId": list(periodResponseSchema),
  "POST /api/waterfall/periods": periodResponseSchema,
  "PATCH /api/waterfall/periods/:id": periodResponseSchema,
  "DELETE /api/waterfall/periods/:id": noContent,
  "GET /api/waterfall/subcategories/:tier": list(subcategoryResponseSchema),
  "GET /api/waterfall/subcategories/:tier/counts": subcategoryCountsResponseSchema,
  "PUT /api/waterfall/subcategories/:tier": list(subcategoryResponseSchema),
  "POST /api/waterfall/subcategories/:tier": subcategoryResponseSchema,
  "POST /api/waterfall/subcategories/reset": noContent,

  // ── Assets and accounts ─────────────────────────────────────────────────
  "GET /api/assets/summary": assetsSummaryResponseSchema,
  "GET /api/assets/assets/:type": list(assetItemResponseSchema),
  "POST /api/assets/assets": assetResponseSchema,
  "PATCH /api/assets/assets/:id": assetResponseSchema,
  "DELETE /api/assets/assets/:id": noContent,
  "POST /api/assets/assets/:id/balance": assetBalanceResponseSchema,
  "GET /api/assets/assets/:id/balances": list(assetBalanceResponseSchema),
  "PATCH /api/assets/assets/:id/balances/:balanceId": assetBalanceResponseSchema,
  "DELETE /api/assets/assets/:id/balances/:balanceId": noContent,
  "POST /api/assets/assets/:id/confirm": assetResponseSchema,
  "GET /api/assets/accounts/isa-allowance": isaAllowanceResponseSchema,
  "GET /api/assets/accounts/:type": list(accountItemResponseSchema),
  "POST /api/assets/accounts": accountResponseSchema,
  "PATCH /api/assets/accounts/:id": accountResponseSchema,
  "DELETE /api/assets/accounts/:id": noContent,
  "POST /api/assets/accounts/:id/balance": accountBalanceResponseSchema,
  "GET /api/assets/accounts/:id/balances": list(accountBalanceResponseSchema),
  "PATCH /api/assets/accounts/:id/balances/:balanceId": accountBalanceResponseSchema,
  "DELETE /api/assets/accounts/:id/balances/:balanceId": noContent,
  "POST /api/assets/accounts/:id/confirm": accountResponseSchema,

  // ── Cashflow and forecast ───────────────────────────────────────────────
  "GET /api/cashflow/projection": cashflowProjectionResponseSchema,
  "GET /api/cashflow/month": cashflowMonthDetailResponseSchema,
  "GET /api/cashflow/shortfall": cashflowShortfallResponseSchema,
  "GET /api/cashflow/linkable-accounts": list(linkableAccountResponseSchema),
  "PATCH /api/cashflow/linkable-accounts/:accountId": linkedAccountUpdateResponseSchema,
  "POST /api/cashflow/linkable-accounts/bulk": list(linkedAccountUpdateResponseSchema),
  "GET /api/forecast": ForecastProjectionSchema,

  // ── Planner ─────────────────────────────────────────────────────────────
  "GET /api/planner/purchases": list(purchaseItemResponseSchema),
  "POST /api/planner/purchases": purchaseItemResponseSchema,
  "PATCH /api/planner/purchases/:id": purchaseItemResponseSchema,
  "DELETE /api/planner/purchases/:id": noContent,
  "GET /api/planner/budget/:year": yearBudgetResponseSchema,
  "PUT /api/planner/budget/:year": yearBudgetResponseSchema,

  // ── Gifts ───────────────────────────────────────────────────────────────
  "GET /api/gifts/settings": giftPlannerSettingsResponseSchema,
  "GET /api/gifts/state": giftPlannerStateResponseSchema,
  "GET /api/gifts/upcoming": giftUpcomingResponseSchema,
  "GET /api/gifts/years": z.array(z.number().int()),
  "GET /api/gifts/config/people": list(giftConfigPersonResponseSchema),
  "GET /api/gifts/config/events": list(giftEventResponseSchema),
  "GET /api/gifts/config/quick-add-matrix": giftQuickAddMatrixResponseSchema,
  "POST /api/gifts/people": giftPersonResponseSchema,
  "GET /api/gifts/people/:id": giftPersonDetailResponseSchema,
  "PATCH /api/gifts/people/:id": giftPersonResponseSchema,
  "DELETE /api/gifts/people/:id": noContent,
  "POST /api/gifts/events": giftEventResponseSchema,
  "PATCH /api/gifts/events/:id": giftEventResponseSchema,
  "DELETE /api/gifts/events/:id": noContent,
  "PUT /api/gifts/allocations/:personId/:eventId/:year": giftAllocationResponseSchema,
  "POST /api/gifts/allocations/bulk": giftBulkAllocationResponseSchema,
  "PUT /api/gifts/budget/:year": giftBudgetSetResponseSchema,
  "PUT /api/gifts/mode": giftPlannerSettingsResponseSchema,
  "DELETE /api/gifts/rollover-banner/:year": noContent,

  // ── Snapshots and review session ────────────────────────────────────────
  "GET /api/snapshots": list(snapshotListItemResponseSchema),
  "POST /api/snapshots": snapshotDetailResponseSchema,
  "GET /api/snapshots/:id": snapshotDetailResponseSchema,
  "PATCH /api/snapshots/:id": snapshotDetailResponseSchema,
  "DELETE /api/snapshots/:id": noContent,
  /** null when no review is in progress. */
  "GET /api/review-session": reviewSessionResponseSchema.nullable(),
  "POST /api/review-session": reviewSessionResponseSchema,
  "PATCH /api/review-session": reviewSessionResponseSchema,
  "DELETE /api/review-session": noContent,

  // ── Search, audit and security activity ─────────────────────────────────
  "GET /api/search": SearchResponseSchema,
  "GET /api/audit-log": AuditLogResponseSchema,
  "GET /api/security-activity": SecurityActivityResponseSchema,
} as const satisfies Record<string, z.ZodTypeAny>;

export type ApiRoute = keyof typeof apiContract;

/** The success body of a route, as the client receives it. */
export type ApiResponse<K extends ApiRoute> = z.infer<(typeof apiContract)[K]>;
