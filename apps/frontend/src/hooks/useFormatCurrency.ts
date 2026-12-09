import { useCallback } from "react";
import { useSettings } from "@/hooks/useSettings";
import { formatCurrency } from "@/utils/format";

/** The household's "show pence" display setting (false until settings load). */
export function useShowPence(): boolean {
  const { data: settings } = useSettings();
  return settings?.showPence ?? false;
}

/**
 * A currency formatter bound to the household's "show pence" setting, so
 * components never look the setting up or pass it by hand:
 *
 *   const formatCurrency = useFormatCurrency();
 *   formatCurrency(1234.5); // "£1,235" or "£1,234.50"
 *
 * Pure functions (no hooks) still take `showPence` explicitly; get it from
 * {@link useShowPence}.
 */
export function useFormatCurrency(): (value: number) => string {
  const showPence = useShowPence();
  return useCallback((value: number) => formatCurrency(value, showPence), [showPence]);
}
