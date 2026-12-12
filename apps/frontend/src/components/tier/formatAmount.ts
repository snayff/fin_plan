import { toGBP, toMonthlyAmount, toYearlyAmount } from "@finplan/shared";
import type { Frequency } from "@finplan/shared";
import { formatCurrency } from "@/utils/format";

export function formatItemAmount(
  amount: number,
  spendType: Frequency,
  showPence: boolean
): {
  primary: string;
  secondary: string | null;
  label: string | null;
} {
  if (spendType === "monthly") {
    return { primary: formatCurrency(toGBP(amount), showPence), secondary: null, label: null };
  }
  if (spendType === "weekly") {
    const monthly = showPence
      ? toMonthlyAmount(amount, "weekly")
      : Math.round(toMonthlyAmount(amount, "weekly"));
    return {
      primary: formatCurrency(toGBP(amount), showPence),
      secondary: `${formatCurrency(toGBP(monthly), showPence)}/mo`,
      label: null,
    };
  }
  if (spendType === "quarterly") {
    const monthly = showPence
      ? toMonthlyAmount(amount, "quarterly")
      : Math.round(toMonthlyAmount(amount, "quarterly"));
    return {
      primary: formatCurrency(toGBP(amount), showPence),
      secondary: `${formatCurrency(toGBP(monthly), showPence)}/mo`,
      label: null,
    };
  }
  if (spendType === "yearly") {
    const monthly = showPence
      ? toMonthlyAmount(amount, "yearly")
      : Math.round(toMonthlyAmount(amount, "yearly"));
    return {
      primary: formatCurrency(toGBP(amount), showPence),
      secondary: `${formatCurrency(toGBP(monthly), showPence)}/mo`,
      label: null,
    };
  }
  // one_off
  const monthly = showPence
    ? toMonthlyAmount(amount, "one_off")
    : Math.round(toMonthlyAmount(amount, "one_off"));
  return {
    primary: formatCurrency(toGBP(amount), showPence),
    secondary: `${formatCurrency(toGBP(monthly), showPence)}/mo`,
    label: "One-off",
  };
}

interface AmountLine {
  value: string;
  bright: boolean;
}

export interface TwoLineAmount {
  monthly: AmountLine;
  yearly: AmountLine | null;
}

export function formatTwoLineAmount(
  amount: number,
  spendType: Frequency,
  showPence: boolean
): TwoLineAmount {
  if (spendType === "one_off") {
    return {
      monthly: { value: formatCurrency(toGBP(amount), showPence), bright: true },
      yearly: null,
    };
  }

  const monthlyAmt = showPence
    ? toMonthlyAmount(amount, spendType)
    : Math.round(toMonthlyAmount(amount, spendType));
  const yearlyAmt = toYearlyAmount(amount, spendType);

  return {
    monthly: {
      value: `${formatCurrency(toGBP(monthlyAmt), showPence)}/mo`,
      bright: true,
    },
    yearly: {
      value: `${formatCurrency(toGBP(yearlyAmt), showPence)}/yr`,
      bright: false,
    },
  };
}
