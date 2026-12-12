import type { Frequency } from "../schemas/waterfall.schemas";

const MONTHS_PER_YEAR = 12;
const WEEKS_PER_YEAR = 52;

export function toMonthlyAmount(amount: number, freq: Frequency): number {
  switch (freq) {
    case "monthly":
      return amount;
    case "weekly":
      return (amount * WEEKS_PER_YEAR) / MONTHS_PER_YEAR;
    case "quarterly":
      return amount / 3;
    case "yearly":
      return amount / MONTHS_PER_YEAR;
    case "one_off":
      return 0;
  }
}

export function toYearlyAmount(amount: number, freq: Frequency): number {
  switch (freq) {
    case "monthly":
      return amount * MONTHS_PER_YEAR;
    case "weekly":
      return amount * WEEKS_PER_YEAR;
    case "quarterly":
      return amount * 4;
    case "yearly":
      return amount;
    case "one_off":
      return 0;
  }
}

export function isRecurring(freq: Frequency): boolean {
  return freq !== "one_off";
}
