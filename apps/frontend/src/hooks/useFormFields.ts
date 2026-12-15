import { useCallback, useState } from "react";
import { parseCurrency } from "@/components/common/formStyles";
import { useFormatCurrency } from "@/hooks/useFormatCurrency";

/**
 * Inline field errors keyed by field. `report` replaces them all and returns
 * true when there are none (the form may save); `clearError` drops one when the
 * user edits that field.
 */
export function useFieldErrors<K extends string>() {
  const [errors, setErrors] = useState<Partial<Record<K, string>>>({});
  const clearError = useCallback(
    (key: K) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e)),
    []
  );
  const report = useCallback((next: Partial<Record<K, string>>) => {
    setErrors(next);
    return Object.values(next).every((v) => !v);
  }, []);
  return { errors, clearError, report };
}

/**
 * A text amount field that shows the typed value while focused and the
 * formatted currency (honouring "show pence") once it loses focus.
 * Spread `inputProps` on the <input> and handle onChange with `setRaw`.
 */
export function useCurrencyInput(initial = "") {
  const formatCurrency = useFormatCurrency();
  const [raw, setRaw] = useState(initial);
  const [focused, setFocused] = useState(false);
  const parsed = parseCurrency(raw);
  return {
    raw,
    setRaw,
    inputProps: {
      type: "text",
      inputMode: "decimal" as const,
      value: !focused && raw && !isNaN(parsed) ? formatCurrency(parsed) : raw,
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
    },
  };
}
