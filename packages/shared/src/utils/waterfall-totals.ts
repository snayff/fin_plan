import type { IncomeFrequency, SpendType } from "../schemas/waterfall.schemas";
import { toMonthlyAmount } from "./frequency";
import { toGBP } from "./toGBP";

/**
 * Waterfall totals — the one definition both apps use. Two rules hold at once:
 *
 * 1. A total is the sum of the unrounded monthly-equivalent amounts, rounded
 *    once with `toGBP`. Rounding each item first and then summing drifts:
 *    three £10 weekly items are £43.333… each, which rounds to £43.33 and sums
 *    to £129.99, where the true total is £130.00.
 * 2. The parts shown under a total add up to it exactly (issue #120). The
 *    parts are rounded with `allocatePence` (largest remainder), so three
 *    £33.333… items show as £33.34, £33.33 and £33.33 under £100.00.
 */
export function sumMonthly<T extends { amount: number }>(
  items: readonly T[],
  freqOf: (item: T) => SpendType | IncomeFrequency
): number {
  return toGBP(rawMonthly(items, freqOf));
}

function rawMonthly<T extends { amount: number }>(
  items: readonly T[],
  freqOf: (item: T) => SpendType | IncomeFrequency
): number {
  return items.reduce((sum, item) => sum + toMonthlyAmount(item.amount, freqOf(item)), 0);
}

/**
 * Round each value to whole pence so the rounded values sum exactly to
 * `total` (the largest-remainder method). `total` defaults to `toGBP` of the
 * unrounded sum; pass it when the values are the parts of a total that was
 * itself rounded as a part of something bigger, so the levels stay consistent.
 *
 * Each value is first rounded down to the penny; the pence left over are then
 * given out one each to the values with the largest remainders. Ties go to the
 * earlier value, so the result depends only on the input order. Works for
 * negative values too (rounding down is towards −∞, so remainders are never
 * negative).
 */
export function allocatePence(values: readonly number[], total?: number): number[] {
  if (values.length === 0) return [];
  // Clear float noise (33.33 * 100 is 3332.9999…) before taking the floor.
  const raw = values.map((v) => Math.round(v * 100 * 1e6) / 1e6);
  const floors = raw.map((r) => Math.floor(r));
  const target = Math.round(toGBP(total ?? values.reduce((sum, v) => sum + v, 0)) * 100);
  let leftover = target - floors.reduce((sum, f) => sum + f, 0);

  const byRemainder = raw
    .map((r, i) => ({ i, remainder: r - floors[i]! }))
    .sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  const pence = [...floors];
  // Usually 0 ≤ leftover ≤ n. A given `total` can sit a penny or so outside
  // that: extra pence go round again, and a shortfall comes off the smallest
  // remainders first.
  for (let k = 0; leftover > 0; k++, leftover--) {
    pence[byRemainder[k % byRemainder.length]!.i]! += 1;
  }
  for (let k = 0; leftover < 0; k++, leftover++) {
    pence[byRemainder[byRemainder.length - 1 - (k % byRemainder.length)]!.i]! -= 1;
  }
  return pence.map((p) => p / 100 + 0); // + 0 turns -0 into 0
}

/**
 * The total of some groups of items and each group's share of it: the total
 * is `sumMonthly` of every item, and the parts are the groups' unrounded sums
 * allocated with `allocatePence`, so they add up to the total exactly. Pass
 * `items.map((i) => [i])` for one part per item.
 */
export function splitMonthly<T extends { amount: number }>(
  groups: readonly (readonly T[])[],
  freqOf: (item: T) => SpendType | IncomeFrequency,
  /** The total to split, when it was rounded as a part of a bigger total. */
  total?: number
): { total: number; parts: number[] } {
  const raws = groups.map((g) => rawMonthly(g, freqOf));
  const rounded = total ?? toGBP(raws.reduce((sum, r) => sum + r, 0));
  return { total: rounded, parts: allocatePence(raws, rounded) };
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
