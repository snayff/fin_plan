/**
 * The API contract: every route, keyed `"METHOD /path/:param"` exactly as the
 * backend registers it, mapped to its schemas. It is the one source for both
 * sides of the wire:
 *
 * - `res` — the success body. `noContent` marks a route that answers 204.
 * - `params`, `query`, `body` — the request inputs the backend parses (see
 *   `defineRoute` in the backend). A route without `query` or `body` takes
 *   none, or reads it raw. Path params without a `params` schema are ids
 *   (`idSchema`), see `paramsSchema`.
 *
 * The backend registers and validates every route from this map, and its
 * journey tests parse every response through it (a test fails if a registered
 * route has no entry or an entry has no route). The frontend's `api()` client
 * and MSW handlers are typed from it.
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
  periodResponseSchema,
  subcategoryCountsResponseSchema,
  subcategoryResponseSchema,
  userResponseSchema,
  waterfallSummaryResponseSchema,
} from "./responses";
import { AuditLogResponseSchema, SecurityActivityResponseSchema } from "./audit.schemas";
import { ForecastProjectionSchema } from "./forecast.schemas";
import { SearchResponseSchema } from "./search.schemas";
import { householdExportSchema, importResultSchema } from "./export-import.schemas";

import {
  accountTypeParamSchema,
  assetTypeParamSchema,
  closeAccountSchema,
  createAccountSchema,
  createAssetSchema,
  listDisposedQuerySchema,
  recordAccountBalanceSchema,
  recordAssetBalanceSchema,
  updateAccountSchema,
  updateAssetSchema,
  updateBalanceEntrySchema,
} from "./assets.schemas";
import { AuditLogQuerySchema, SecurityActivityQuerySchema } from "./audit.schemas";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
} from "./auth.schemas";
import {
  bulkUpdateLinkedAccountsSchema,
  cashflowMonthDetailQuerySchema,
  cashflowProjectionQuerySchema,
  cashflowShortfallQuerySchema,
  updateLinkedAccountSchema,
} from "./cashflow.schemas";
import { idSchema, yearParamSchema, yearQuerySchema } from "./common.schemas";
import { importOptionsSchema } from "./export-import.schemas";
import { ForecastQuerySchema } from "./forecast.schemas";
import {
  bulkUpsertAllocationsSchema,
  createGiftEventSchema,
  createGiftPersonSchema,
  giftAllocationParamsSchema,
  giftConfigPeopleQuerySchema,
  setGiftBudgetSchema,
  setGiftPlannerModeSchema,
  updateGiftEventSchema,
  updateGiftPersonSchema,
  upsertGiftAllocationSchema,
} from "./gifts.schemas";
import {
  acceptInviteSchema,
  createHouseholdInviteSchema,
  createHouseholdSchema,
  createMemberSchema,
  deleteMemberSchema,
  inviteTokenParamsSchema,
  renameHouseholdSchema,
  updateMemberRoleSchema,
  updateMemberSchema,
} from "./household.schemas";
import { SearchQuerySchema } from "./search.schemas";
import { updateSettingsSchema } from "./settings.schemas";
import {
  batchSaveSubcategoriesSchema,
  createCommittedItemSchema,
  createDiscretionaryItemSchema,
  createIncomeSourceSchema,
  createPeriodSchema,
  createSubcategorySchema,
  deleteAllWaterfallSchema,
  periodItemParamsSchema,
  resetSubcategoriesSchema,
  updateCommittedItemSchema,
  updateDiscretionaryItemSchema,
  updateIncomeSourceSchema,
  updatePeriodSchema,
  waterfallTierParamSchema,
} from "./waterfall.schemas";

/** A route that answers 204 with no body. */
export const noContent = z.undefined();

const list = <T extends z.ZodTypeAny>(item: T) => z.array(item);

export const apiContract = {
  "GET /health": { res: healthResponseSchema },

  // ── Auth ────────────────────────────────────────────────────────────────
  "GET /api/auth/csrf-token": { res: csrfTokenResponseSchema },
  "POST /api/auth/register": { res: authSessionResponseSchema, body: registerSchema },
  "POST /api/auth/login": { res: authSessionResponseSchema, body: loginSchema },
  // 204 when there is no refresh cookie (a signed-out visit).
  "POST /api/auth/refresh": { res: authRefreshResponseSchema.or(noContent) },
  "POST /api/auth/logout": { res: noContent },
  "GET /api/auth/me": { res: userResponseSchema },
  "PATCH /api/auth/me": { res: userResponseSchema, body: updateProfileSchema },
  "POST /api/auth/change-password": { res: noContent, body: changePasswordSchema },
  "POST /api/auth/forgot-password": { res: noContent, body: forgotPasswordSchema },
  "POST /api/auth/reset-password": { res: noContent, body: resetPasswordSchema },

  // ── Invites ─────────────────────────────────────────────────────────────
  "GET /api/auth/invite/:token": {
    res: inviteDetailResponseSchema,
    params: inviteTokenParamsSchema,
  },
  "POST /api/auth/invite/:token/accept": {
    res: authSessionResponseSchema,
    params: inviteTokenParamsSchema,
    body: acceptInviteSchema,
  },
  "POST /api/auth/invite/:token/join": {
    res: householdResponseSchema,
    params: inviteTokenParamsSchema,
  },

  // ── Households and members ──────────────────────────────────────────────
  "GET /api/households": { res: list(membershipResponseSchema) },
  "POST /api/households": { res: householdResponseSchema, body: createHouseholdSchema },
  "GET /api/households/:id": { res: householdDetailResponseSchema },
  "PATCH /api/households/:id": { res: householdResponseSchema, body: renameHouseholdSchema },
  "DELETE /api/households/:id": { res: noContent },
  "POST /api/households/:id/switch": { res: noContent },
  "DELETE /api/households/:id/leave": { res: noContent },
  "POST /api/households/:id/invite": {
    res: inviteCreateResponseSchema,
    body: createHouseholdInviteSchema,
  },
  "DELETE /api/households/:id/invites/:inviteId": { res: noContent },
  "DELETE /api/households/:id/members/:memberId": { res: noContent },
  "PATCH /api/households/:householdId/members/:userId/role": {
    res: memberResponseSchema,
    body: updateMemberRoleSchema,
  },
  "GET /api/households/:id/member-profiles": { res: list(memberWithUserResponseSchema) },
  "POST /api/households/:id/member-profiles": {
    res: memberResponseSchema,
    body: createMemberSchema,
  },
  "PATCH /api/households/:id/member-profiles/:memberId": {
    res: memberResponseSchema,
    body: updateMemberSchema,
  },
  "DELETE /api/households/:id/member-profiles/:memberId": {
    res: noContent,
    body: deleteMemberSchema.optional(),
  },

  // ── Export and import ───────────────────────────────────────────────────
  "GET /api/households/export": { res: householdExportSchema },
  "POST /api/households/validate-import": { res: importValidationResponseSchema },
  "POST /api/households/import": { res: importResultSchema, query: importOptionsSchema },

  // ── Settings ────────────────────────────────────────────────────────────
  "GET /api/settings": { res: householdSettingsResponseSchema },
  "PATCH /api/settings": { res: householdSettingsResponseSchema, body: updateSettingsSchema },

  // ── Waterfall ───────────────────────────────────────────────────────────
  "GET /api/waterfall": { res: waterfallSummaryResponseSchema },
  "GET /api/waterfall/financial-summary": { res: financialSummaryResponseSchema },
  "GET /api/waterfall/income": { res: list(incomeSourceResponseSchema) },
  "POST /api/waterfall/income": { res: incomeSourceResponseSchema, body: createIncomeSourceSchema },
  "PATCH /api/waterfall/income/:id": {
    res: incomeSourceResponseSchema,
    body: updateIncomeSourceSchema,
  },
  "DELETE /api/waterfall/income/:id": { res: noContent },
  "POST /api/waterfall/income/:id/confirm": { res: incomeSourceResponseSchema },
  "GET /api/waterfall/committed": { res: list(committedItemResponseSchema) },
  "POST /api/waterfall/committed": {
    res: committedItemResponseSchema,
    body: createCommittedItemSchema,
  },
  "PATCH /api/waterfall/committed/:id": {
    res: committedItemResponseSchema,
    body: updateCommittedItemSchema,
  },
  "DELETE /api/waterfall/committed/:id": { res: noContent },
  "POST /api/waterfall/committed/:id/confirm": { res: committedItemResponseSchema },
  "GET /api/waterfall/discretionary": { res: list(discretionaryItemResponseSchema) },
  "POST /api/waterfall/discretionary": {
    res: discretionaryItemResponseSchema,
    body: createDiscretionaryItemSchema,
  },
  "PATCH /api/waterfall/discretionary/:id": {
    res: discretionaryItemResponseSchema,
    body: updateDiscretionaryItemSchema,
  },
  "DELETE /api/waterfall/discretionary/:id": { res: noContent },
  "POST /api/waterfall/discretionary/:id/confirm": { res: discretionaryItemResponseSchema },
  "DELETE /api/waterfall/all": { res: noContent, body: deleteAllWaterfallSchema },
  "GET /api/waterfall/periods/:itemType/:itemId": {
    res: list(periodResponseSchema),
    params: periodItemParamsSchema,
  },
  "POST /api/waterfall/periods": { res: periodResponseSchema, body: createPeriodSchema },
  "PATCH /api/waterfall/periods/:id": { res: periodResponseSchema, body: updatePeriodSchema },
  "DELETE /api/waterfall/periods/:id": { res: noContent },
  "GET /api/waterfall/subcategories/:tier": {
    res: list(subcategoryResponseSchema),
    params: waterfallTierParamSchema,
  },
  "GET /api/waterfall/subcategories/:tier/counts": {
    res: subcategoryCountsResponseSchema,
    params: waterfallTierParamSchema,
  },
  "PUT /api/waterfall/subcategories/:tier": {
    res: list(subcategoryResponseSchema),
    params: waterfallTierParamSchema,
    body: batchSaveSubcategoriesSchema,
  },
  "POST /api/waterfall/subcategories/:tier": {
    res: subcategoryResponseSchema,
    params: waterfallTierParamSchema,
    body: createSubcategorySchema,
  },
  "POST /api/waterfall/subcategories/reset": { res: noContent, body: resetSubcategoriesSchema },

  // ── Assets and accounts ─────────────────────────────────────────────────
  "GET /api/assets/summary": { res: assetsSummaryResponseSchema },
  "GET /api/assets/assets/:type": {
    res: list(assetItemResponseSchema),
    params: assetTypeParamSchema,
    query: listDisposedQuerySchema,
  },
  "POST /api/assets/assets": { res: assetResponseSchema, body: createAssetSchema },
  "PATCH /api/assets/assets/:id": { res: assetResponseSchema, body: updateAssetSchema },
  "DELETE /api/assets/assets/:id": { res: noContent },
  "POST /api/assets/assets/:id/balance": {
    res: assetBalanceResponseSchema,
    body: recordAssetBalanceSchema,
  },
  "GET /api/assets/assets/:id/balances": { res: list(assetBalanceResponseSchema) },
  "PATCH /api/assets/assets/:id/balances/:balanceId": {
    res: assetBalanceResponseSchema,
    body: updateBalanceEntrySchema,
  },
  "DELETE /api/assets/assets/:id/balances/:balanceId": { res: noContent },
  "POST /api/assets/assets/:id/confirm": { res: assetResponseSchema },
  "GET /api/assets/accounts/isa-allowance": { res: isaAllowanceResponseSchema },
  "GET /api/assets/accounts/:type": {
    res: list(accountItemResponseSchema),
    params: accountTypeParamSchema,
    query: listDisposedQuerySchema,
  },
  "POST /api/assets/accounts": { res: accountResponseSchema, body: createAccountSchema },
  "PATCH /api/assets/accounts/:id": { res: accountResponseSchema, body: updateAccountSchema },
  "DELETE /api/assets/accounts/:id": { res: noContent },
  "POST /api/assets/accounts/:id/balance": {
    res: accountBalanceResponseSchema,
    body: recordAccountBalanceSchema,
  },
  "GET /api/assets/accounts/:id/balances": { res: list(accountBalanceResponseSchema) },
  "PATCH /api/assets/accounts/:id/balances/:balanceId": {
    res: accountBalanceResponseSchema,
    body: updateBalanceEntrySchema,
  },
  "DELETE /api/assets/accounts/:id/balances/:balanceId": { res: noContent },
  "POST /api/assets/accounts/:id/close": { res: accountResponseSchema, body: closeAccountSchema },
  "POST /api/assets/accounts/:id/confirm": { res: accountResponseSchema },

  // ── Cashflow and forecast ───────────────────────────────────────────────
  "GET /api/cashflow/projection": {
    res: cashflowProjectionResponseSchema,
    query: cashflowProjectionQuerySchema,
  },
  "GET /api/cashflow/month": {
    res: cashflowMonthDetailResponseSchema,
    query: cashflowMonthDetailQuerySchema,
  },
  "GET /api/cashflow/shortfall": {
    res: cashflowShortfallResponseSchema,
    query: cashflowShortfallQuerySchema,
  },
  "GET /api/cashflow/linkable-accounts": { res: list(linkableAccountResponseSchema) },
  "PATCH /api/cashflow/linkable-accounts/:accountId": {
    res: linkedAccountUpdateResponseSchema,
    body: updateLinkedAccountSchema,
  },
  "POST /api/cashflow/linkable-accounts/bulk": {
    res: list(linkedAccountUpdateResponseSchema),
    body: bulkUpdateLinkedAccountsSchema,
  },
  "GET /api/forecast": { res: ForecastProjectionSchema, query: ForecastQuerySchema },

  // ── Gifts ───────────────────────────────────────────────────────────────
  "GET /api/gifts/settings": { res: giftPlannerSettingsResponseSchema },
  "GET /api/gifts/state": { res: giftPlannerStateResponseSchema, query: yearQuerySchema },
  "GET /api/gifts/upcoming": { res: giftUpcomingResponseSchema, query: yearQuerySchema },
  "GET /api/gifts/years": { res: z.array(z.number().int()) },
  "GET /api/gifts/config/people": {
    res: list(giftConfigPersonResponseSchema),
    query: giftConfigPeopleQuerySchema,
  },
  "GET /api/gifts/config/events": { res: list(giftEventResponseSchema) },
  "GET /api/gifts/config/quick-add-matrix": {
    res: giftQuickAddMatrixResponseSchema,
    query: yearQuerySchema,
  },
  "POST /api/gifts/people": { res: giftPersonResponseSchema, body: createGiftPersonSchema },
  "GET /api/gifts/people/:id": { res: giftPersonDetailResponseSchema, query: yearQuerySchema },
  "PATCH /api/gifts/people/:id": { res: giftPersonResponseSchema, body: updateGiftPersonSchema },
  "DELETE /api/gifts/people/:id": { res: noContent },
  "POST /api/gifts/events": { res: giftEventResponseSchema, body: createGiftEventSchema },
  "PATCH /api/gifts/events/:id": { res: giftEventResponseSchema, body: updateGiftEventSchema },
  "DELETE /api/gifts/events/:id": { res: noContent },
  "PUT /api/gifts/allocations/:personId/:eventId/:year": {
    res: giftAllocationResponseSchema,
    params: giftAllocationParamsSchema,
    body: upsertGiftAllocationSchema,
  },
  "POST /api/gifts/allocations/bulk": {
    res: giftBulkAllocationResponseSchema,
    body: bulkUpsertAllocationsSchema,
  },
  "PUT /api/gifts/budget/:year": {
    res: giftBudgetSetResponseSchema,
    params: yearParamSchema,
    body: setGiftBudgetSchema,
  },
  "PUT /api/gifts/mode": { res: giftPlannerSettingsResponseSchema, body: setGiftPlannerModeSchema },
  "DELETE /api/gifts/rollover-banner/:year": { res: noContent, params: yearParamSchema },

  // ── Search, audit and security activity ─────────────────────────────────
  "GET /api/search": { res: SearchResponseSchema, query: SearchQuerySchema },
  "GET /api/audit-log": { res: AuditLogResponseSchema, query: AuditLogQuerySchema },
  "GET /api/security-activity": {
    res: SecurityActivityResponseSchema,
    query: SecurityActivityQuerySchema,
  },
} as const satisfies Record<string, ApiContractEntry>;

/** One route's schemas. */
export interface ApiContractEntry {
  res: z.ZodTypeAny;
  params?: z.ZodTypeAny;
  query?: z.ZodTypeAny;
  body?: z.ZodTypeAny;
}

export type ApiRoute = keyof typeof apiContract;

/** The `:name` segments of a contract key's path. */
export type PathParamNames<P extends string> = P extends `${string}:${infer Name}/${infer Rest}`
  ? Name | PathParamNames<`/${Rest}`>
  : P extends `${string}:${infer Name}`
    ? Name
    : never;

type Entry<K extends ApiRoute> = (typeof apiContract)[K];
type Part<K extends ApiRoute, P extends keyof ApiContractEntry> =
  Entry<K> extends Record<P, infer S extends z.ZodTypeAny> ? S : undefined;

/** The success body of a route, as the client receives it. */
export type ApiResponse<K extends ApiRoute> = z.infer<Entry<K>["res"]>;

/** A request input as the client sends it (`undefined` when the route takes none). */
export type ApiInput<K extends ApiRoute, P extends "params" | "query" | "body"> =
  Part<K, P> extends z.ZodTypeAny ? z.input<Part<K, P>> : undefined;

/** A request input as the backend handler receives it, after parsing. */
export type ApiParsed<K extends ApiRoute, P extends "params" | "query" | "body"> =
  Part<K, P> extends z.ZodTypeAny
    ? z.output<Part<K, P>>
    : P extends "params"
      ? Record<PathParamNames<K>, string>
      : unknown;

/** Split a contract key into its method and path. */
export function splitRoute(key: ApiRoute): { method: string; path: string } {
  const [method, path] = key.split(" ") as [string, string];
  return { method, path };
}

/**
 * A route's params schema: its own, or, for a path with `:name` segments and
 * no `params` entry, an object of ids. Undefined for a path without params.
 */
export function paramsSchema(key: ApiRoute): z.ZodTypeAny | undefined {
  const entry: ApiContractEntry = apiContract[key];
  if (entry.params) return entry.params;
  const names = [...splitRoute(key).path.matchAll(/:(\w+)/g)].map((m) => m[1]!);
  if (names.length === 0) return undefined;
  return z.object(Object.fromEntries(names.map((name) => [name, idSchema])));
}
