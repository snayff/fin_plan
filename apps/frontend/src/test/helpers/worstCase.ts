// Worst-case values for frontend tests and verification: the inputs that break
// money displays and layouts. Use them wherever a component shows amounts,
// counts or member names (UI-009: amounts are never truncated).

/** Amounts in pounds that a display must show whole and correctly signed. */
export const worstCaseAmounts = {
  zero: 0,
  penny: 0.01,
  negative: -1234.56,
  /** 0.1 + 0.2: a sum that carries float residue and must still show £0.30. */
  floatResidue: 0.1 + 0.2,
  large: 98_765_432.1,
  veryLarge: 1_234_567_890.99,
} as const;

/** Counts that change wording or layout: none, one (singular), and many. */
export const worstCaseCounts = [0, 1, 2, 250] as const;

/** A placeholder member name long enough to wrap or overflow a narrow column. */
export const longMemberName = "Jane Alexandra Montgomery-Fitzwilliam Smith-Worthington";

/** `count` rows built by `make`, for lists and tables that must cope with many rows. */
export function manyRows<T>(count: number, make: (index: number) => T): T[] {
  return Array.from({ length: count }, (_, index) => make(index));
}
