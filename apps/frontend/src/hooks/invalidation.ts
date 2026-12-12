/**
 * Which cached queries a kind of write makes stale.
 *
 * Mutations pass these to `meta.invalidates`; the shared handler in
 * `lib/queryClient.ts` refreshes them when the mutation settles. Keeping the
 * sets here means every mutation of one kind refreshes the same views.
 */

import type { QueryKey } from "@tanstack/react-query";
import type { WaterfallTier } from "@finplan/shared";
import { queryKeys } from "./queryKeys";

/**
 * A monetary change to waterfall items (create / edit / delete / period change):
 * the waterfall summary and financial summary, the forecast, and the cashflow
 * projection, month and shortfall views.
 *
 * Confirm mutations bump `lastReviewedAt` without changing any number and must
 * NOT use this: they refresh review-state surfaces only.
 */
export const waterfallDependents: readonly QueryKey[] = [
  queryKeys.waterfall.summary,
  queryKeys.waterfall.financialSummary,
  queryKeys.forecast.all,
  queryKeys.cashflow.projectionAll,
  queryKeys.cashflow.monthAll,
  queryKeys.cashflow.shortfall,
];

/**
 * Discretionary items can be linked to savings accounts, so their amounts also
 * feed the account lists (linked items) and the ISA allowance forecast.
 */
const discretionaryLinkDependents: readonly QueryKey[] = [
  queryKeys.assets.accountsPrefix,
  queryKeys.isaAllowance,
];

/** A monetary change to one tier's items: the common set plus that tier's list. */
export function tierItemDependents(tier: WaterfallTier): readonly QueryKey[] {
  return [
    ...waterfallDependents,
    queryKeys.waterfall.tierItems(tier),
    ...(tier === "discretionary" ? discretionaryLinkDependents : []),
  ];
}

/**
 * A change to an item's amount periods, by the period API's item type. The
 * tier lists carry each item's current amount and periods, so they refresh too.
 */
export function periodDependents(itemType: string, itemId: string): readonly QueryKey[] {
  return [
    queryKeys.periods.list(itemType, itemId),
    queryKeys.waterfall.tierItemsAll,
    ...waterfallDependents,
    ...(itemType === "discretionary_item" ? discretionaryLinkDependents : []),
  ];
}

/** Every waterfall item may have changed (delete-all, a gift budget sync). */
export const allWaterfallDependents: readonly QueryKey[] = [
  queryKeys.waterfall.all,
  ...waterfallDependents,
  ...discretionaryLinkDependents,
];

/**
 * A change to an asset (create, edit, delete, balance): the assets views, the
 * Overview net worth (part of the financial summary), the forecast, cashflow
 * (disposal proceeds land in accounts) and search results that name it.
 */
export const assetDependents: readonly QueryKey[] = [
  queryKeys.assets.all,
  queryKeys.waterfall.financialSummary,
  queryKeys.forecast.all,
  queryKeys.cashflow.all,
  queryKeys.search.all,
];

/**
 * A change to an account: everything an asset change refreshes, plus the ISA
 * allowance and the discretionary items, which show (and on delete lose) their
 * linked account.
 */
export const accountDependents: readonly QueryKey[] = [
  ...assetDependents,
  queryKeys.isaAllowance,
  queryKeys.waterfall.tierItems("discretionary"),
];

/**
 * A change to household members: their dates of birth and retirement years
 * drive the forecast, items and holdings name their owner, and each member has
 * a gift-planner person.
 */
export const memberDependents: readonly QueryKey[] = [
  queryKeys.forecast.all,
  queryKeys.waterfall.tierItemsAll,
  queryKeys.assets.all,
  queryKeys.isaAllowance,
  queryKeys.gifts.all,
];

/**
 * A change to household settings: growth rates and the ISA limit feed the
 * forecast, the holdings views (effective rates) and the ISA allowance.
 */
export const settingsDependents: readonly QueryKey[] = [
  queryKeys.settings.settings,
  queryKeys.forecast.all,
  queryKeys.assets.all,
  queryKeys.isaAllowance,
];
