import type { IncomeFrequency, SpendType } from "../schemas/waterfall.schemas";
import { toMonthlyAmount } from "./frequency";
import { toGBP } from "./toGBP";

/**
 * Waterfall totals — the one definition both apps use.
 *
 * A total is the sum of the items' unrounded monthly-equivalent amounts,
 * rounded once with `toGBP` at the end. Rounding each item first and then
 * summing drifts: three £10 weekly items are £43.333… each, which rounds to
 * £43.33 and sums to £129.99, where the true total is £130.00.
 */
export function sumMonthly<T extends { amount: number }>(
  items: readonly T[],
  freqOf: (item: T) => SpendType | IncomeFrequency
): number {
  return toGBP(items.reduce((sum, item) => sum + toMonthlyAmount(item.amount, freqOf(item)), 0));
}

/** Committed tier total: monthly-like bills plus the monthly average of non-monthly bills. */
export function committedTotal(committed: { monthlyTotal: number; monthlyAvg12: number }): number {
  return toGBP(committed.monthlyTotal + committed.monthlyAvg12);
}

export interface TierTotals {
  income: number;
  committed: number;
  discretionary: number;
}

export interface Surplus {
  amount: number;
  /** Surplus as a percentage of income, to two decimal places; 0 when there is no income. */
  percentOfIncome: number;
}

/**
 * Surplus from the tier totals. The totals are already whole pence, so the
 * surplus is exactly what is left of the displayed income after the displayed
 * committed and discretionary totals (`toGBP` only clears floating-point noise).
 */
export function computeSurplus({ income, committed, discretionary }: TierTotals): Surplus {
  const amount = toGBP(income - committed - discretionary);
  const percentOfIncome = income > 0 ? toGBP((amount / income) * 100) : 0;
  return { amount, percentOfIncome };
}
