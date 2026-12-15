import { useState } from "react";
import { todayISO } from "@/utils/dates";
import { FormActions, FormField } from "@/components/common/FormField";
import { fieldClass, inputClass } from "@/components/common/formStyles";
import { useFieldErrors } from "@/hooks/useFormFields";

interface Props {
  isSaving?: boolean;
  onSave: (data: { value: number; date: string; note: string | null }) => void;
  onCancel: () => void;
}

export function RecordBalanceInlineForm({ isSaving, onSave, onCancel }: Props) {
  const [value, setValue] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const { errors, clearError, report } = useFieldErrors<"value" | "date">();

  function handleSave() {
    const numValue = parseFloat(value);
    const valid = report({
      value: !value || isNaN(numValue) || numValue < 0 ? "Value must be 0 or more" : undefined,
      date: date > todayISO() ? "Date cannot be in the future" : undefined,
    });
    if (valid) onSave({ value: numValue, date, note: note.trim() || null });
  }

  return (
    <div className="flex flex-col gap-3 pt-1">
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Value (£)" required error={errors.value}>
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            placeholder="0.00"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              clearError("value");
            }}
            aria-label="Balance value"
            className={fieldClass(errors.value, "font-numeric")}
          />
        </FormField>

        <FormField label="Date" required error={errors.date}>
          <input
            type="date"
            max={todayISO()}
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              clearError("date");
            }}
            aria-label="Balance date"
            className={fieldClass(errors.date)}
          />
        </FormField>

        <FormField label="Note (optional)" className="col-span-2">
          <input
            type="text"
            placeholder="e.g. end of year valuation"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-label="Note"
            className={inputClass}
          />
        </FormField>
      </div>

      <FormActions
        onCancel={onCancel}
        onSave={handleSave}
        saveDisabled={isSaving}
        saveLabel={isSaving ? "Saving…" : "Save"}
      />
    </div>
  );
}
