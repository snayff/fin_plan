import { useState } from "react";
import { useCurrencyInput } from "@/hooks/useFormFields";
import { parseCurrency } from "@/components/common/formStyles";
import { isoDateOnly, todayISO } from "@/utils/dates";

/** State of the collapsible "Planned disposal" section shared by the asset and account forms. */
export function usePlannedDisposal(initialDate: string | null, initialAccountId: string | null) {
  const [open, setOpen] = useState(initialDate != null);
  const [date, setDate] = useState(isoDateOnly(initialDate));
  const [accountId, setAccountId] = useState<string | null>(initialAccountId);
  const [error, setError] = useState<string | null>(null);

  const dateSet = open && date.trim() !== "";
  const accountSet = open && !!accountId;
  return {
    open,
    date,
    accountId,
    error,
    toggle() {
      setOpen(!open);
      if (open) {
        setDate("");
        setAccountId(null);
        setError(null);
      }
    },
    setDate(value: string) {
      setDate(value);
      setError(null);
    },
    setAccountId(value: string | null) {
      setAccountId(value);
      setError(null);
    },
    /** A proceeds account needs a date; a date alone just closes the item. Returns true if valid. */
    validate(): boolean {
      const message =
        accountSet && !dateSet ? "Set a disposal date, or clear the proceeds account." : null;
      setError(message);
      return message === null;
    },
    values: {
      disposedAt: dateSet ? date : null,
      disposalAccountId: accountSet ? accountId : null,
    },
  };
}
export type PlannedDisposal = ReturnType<typeof usePlannedDisposal>;

/**
 * The value field (+ "As of" date when adding) shared by the asset and account
 * forms. Adding records an optional opening value; editing corrects the latest
 * recorded value.
 */
export function useHoldingValue(mode: "add" | "edit", initialCurrentValue: number | null) {
  const value = useCurrencyInput(
    mode === "edit" && initialCurrentValue != null ? String(initialCurrentValue) : ""
  );
  const [date, setDate] = useState(todayISO());

  /** Errors for the value and date fields, and the fields to save when they are valid. */
  function validate() {
    const parsed = value.raw.trim() === "" ? undefined : parseCurrency(value.raw);
    const errors: { value?: string; date?: string } = {};
    // An opening value must be positive; an edited value may be corrected to £0.
    if (parsed !== undefined && (isNaN(parsed) || parsed < (mode === "add" ? 0.01 : 0))) {
      errors.value = mode === "add" ? "Value must be greater than 0" : "Value must be 0 or more";
    }
    const opening = mode === "add" && parsed !== undefined && !isNaN(parsed);
    // The date only applies when an opening value is being recorded.
    if (opening && date > todayISO()) errors.date = "Date cannot be in the future";
    const changed = mode === "edit" && parsed !== undefined && parsed !== initialCurrentValue;
    return {
      errors,
      values: {
        ...(opening ? { initialValue: parsed, initialValueDate: date } : {}),
        ...(changed ? { currentValue: parsed } : {}),
      },
    };
  }

  return { value, date, setDate, validate };
}
export type HoldingValue = ReturnType<typeof useHoldingValue>;
