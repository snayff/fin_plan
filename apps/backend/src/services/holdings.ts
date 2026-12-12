/**
 * Shared reads and maths for assets and accounts, used by the assets,
 * cashflow and forecast services so the three never disagree on which
 * balance is current, what rate a holding grows at, or what is paid into it.
 */
import { Prisma } from "@prisma/client";
import type { PrismaClient, Frequency } from "@prisma/client";
import { toMonthlyAmount } from "@finplan/shared";

type Db = Pick<PrismaClient, "itemAmountPeriod">;

/**
 * Include for an asset's or account's current balance: the newest date, and
 * on a date with several entries the newest entry (a same-day correction
 * replaces the earlier figure).
 */
export const latestBalanceInclude = {
  balances: {
    orderBy: [{ date: Prisma.SortOrder.desc }, { createdAt: Prisma.SortOrder.desc }],
    take: 1,
  },
} satisfies Prisma.AssetInclude & Prisma.AccountInclude;

// ─── Growth rates ────────────────────────────────────────────────────────────

/** The household's default annual rates, as percentages. */
export interface GrowthRates {
  currentRatePct: number;
  savingsRatePct: number;
  investmentRatePct: number;
  pensionRatePct: number;
  inflationRatePct: number;
}

/** The schema defaults, used when a household has no settings row. */
export const DEFAULT_GROWTH_RATES: Readonly<GrowthRates> = {
  currentRatePct: 0,
  savingsRatePct: 4,
  investmentRatePct: 7,
  pensionRatePct: 6,
  inflationRatePct: 2.5,
};

/** The household's rates from its settings row, defaulting any that are missing. */
export function resolveGrowthRates(row: Partial<GrowthRates> | null | undefined): GrowthRates {
  return {
    currentRatePct: row?.currentRatePct ?? DEFAULT_GROWTH_RATES.currentRatePct,
    savingsRatePct: row?.savingsRatePct ?? DEFAULT_GROWTH_RATES.savingsRatePct,
    investmentRatePct: row?.investmentRatePct ?? DEFAULT_GROWTH_RATES.investmentRatePct,
    pensionRatePct: row?.pensionRatePct ?? DEFAULT_GROWTH_RATES.pensionRatePct,
    inflationRatePct: row?.inflationRatePct ?? DEFAULT_GROWTH_RATES.inflationRatePct,
  };
}

/**
 * An account's effective annual growth rate as a decimal (0.05 for 5%): its
 * own rate when set, otherwise the household's rate for its type.
 */
export function accountEffectiveRate(
  account: { growthRatePct: number | null; type: string },
  rates: GrowthRates
): number {
  if (account.growthRatePct != null) return account.growthRatePct / 100;
  switch (account.type) {
    case "Current":
      return rates.currentRatePct / 100;
    case "Savings":
      return rates.savingsRatePct / 100;
    case "StocksAndShares":
      return rates.investmentRatePct / 100;
    case "Pension":
      return rates.pensionRatePct / 100;
    default:
      return 0;
  }
}

/** An asset's effective annual growth rate as a decimal: its own rate, else 0. */
export function assetEffectiveRate(asset: { growthRatePct: number | null }): number {
  return asset.growthRatePct != null ? asset.growthRatePct / 100 : 0;
}

// ─── Contributions ───────────────────────────────────────────────────────────

/** The amount each discretionary item pays at `now`, from its active period. */
export async function loadActiveItemAmounts(
  db: Db,
  householdId: string,
  itemIds: string[],
  now: Date
): Promise<Map<string, number>> {
  const amounts = new Map<string, number>();
  if (itemIds.length === 0) return amounts;
  const periods = await db.itemAmountPeriod.findMany({
    where: {
      householdId,
      itemType: "discretionary_item",
      itemId: { in: itemIds },
      startDate: { lte: now },
      OR: [{ endDate: null }, { endDate: { gt: now } }],
    },
  });
  for (const period of periods) amounts.set(period.itemId, period.amount);
  return amounts;
}

type LinkedAccount = { id: string; linkedItems: Array<{ id: string; spendType: Frequency }> };

/**
 * Each account's monthly contribution: the monthly equivalent of what its
 * linked discretionary items pay at `now`.
 */
export async function loadMonthlyContributions(
  db: Db,
  householdId: string,
  accounts: LinkedAccount[],
  now: Date
): Promise<Map<string, number>> {
  const itemIds = accounts.flatMap((a) => a.linkedItems.map((i) => i.id));
  const amounts = await loadActiveItemAmounts(db, householdId, itemIds, now);
  const byAccount = new Map<string, number>();
  for (const acc of accounts) {
    byAccount.set(
      acc.id,
      acc.linkedItems.reduce(
        (sum, item) => sum + toMonthlyAmount(amounts.get(item.id) ?? 0, item.spendType),
        0
      )
    );
  }
  return byAccount;
}
