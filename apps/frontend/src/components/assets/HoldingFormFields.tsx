import type { ReactNode } from "react";
import { FormField } from "@/components/common/FormField";
import { fieldClass, inputClass } from "@/components/common/formStyles";
import { todayISO } from "@/utils/dates";
import type { HoldingValue, PlannedDisposal } from "./holdingFormState";

interface HoldingValueFieldsProps {
  mode: "add" | "edit";
  holding: HoldingValue;
  label: ReactNode;
  /** Accessible name of the value input. */
  ariaLabel: string;
  required?: boolean;
  errors: { value?: string; date?: string };
  onEdit: (field: "value" | "date") => void;
  /** Add mode: a note under the value and date. */
  addHint?: ReactNode;
}

/** The value field, plus its "As of" date when adding. */
export function HoldingValueFields({
  mode,
  holding,
  label,
  ariaLabel,
  required,
  errors,
  onEdit,
  addHint,
}: HoldingValueFieldsProps) {
  return (
    <>
      <FormField
        label={label}
        required={required}
        error={errors.value}
        className={mode === "edit" ? "col-span-2" : undefined}
      >
        <input
          {...holding.value.inputProps}
          placeholder="£0.00"
          onChange={(e) => {
            holding.value.setRaw(e.target.value);
            onEdit("value");
          }}
          aria-label={ariaLabel}
          className={fieldClass(errors.value, "font-numeric")}
        />
      </FormField>
      {mode === "add" && (
        <>
          <FormField label="As of" error={errors.date}>
            <input
              type="date"
              max={todayISO()}
              value={holding.date}
              onChange={(e) => {
                holding.setDate(e.target.value);
                onEdit("date");
              }}
              aria-label="Initial value date"
              className={fieldClass(errors.date)}
            />
          </FormField>
          {addHint}
        </>
      )}
    </>
  );
}

interface PlannedDisposalFieldsProps {
  disposal: PlannedDisposal;
  /** Accounts the proceeds can go to. */
  accounts: { id: string; name: string; type: string }[];
}

/** The collapsible "Planned disposal" section: a date and an optional proceeds account. */
export function PlannedDisposalFields({ disposal, accounts }: PlannedDisposalFieldsProps) {
  return (
    <div className="col-span-2 flex flex-col gap-2">
      <button
        type="button"
        onClick={disposal.toggle}
        className="self-start text-xs text-text-tertiary hover:text-text-secondary transition-colors"
        aria-expanded={disposal.open}
      >
        {disposal.open ? "− Planned disposal" : "+ Planned disposal"}
      </button>

      {disposal.open && (
        <div className="grid grid-cols-2 gap-3 pl-1">
          <FormField label="Disposal date">
            <input
              type="date"
              value={disposal.date}
              onChange={(e) => disposal.setDate(e.target.value)}
              aria-label="Disposal date"
              className={inputClass}
            />
          </FormField>
          <FormField label="Proceeds go to">
            <select
              value={disposal.accountId ?? ""}
              onChange={(e) => disposal.setAccountId(e.target.value || null)}
              aria-label="Proceeds go to"
              className={inputClass}
            >
              <option value="">None — just close</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.type})
                </option>
              ))}
            </select>
          </FormField>
          {disposal.error && (
            <p className="col-span-2 -mt-1 text-xs text-attention">{disposal.error}</p>
          )}
        </div>
      )}
    </div>
  );
}
