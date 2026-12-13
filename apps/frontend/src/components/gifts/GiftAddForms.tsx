import { useId, useState } from "react";
import type { CreateGiftEventInput, GiftDateType } from "@finplan/shared";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FormActions, FormField } from "@/components/common/FormField";
import { fieldClass, formPanelClass, selectTriggerClass } from "@/components/common/formStyles";
import { cn } from "@/lib/utils";
import { MONTHS, daysForMonth } from "./giftDates";

interface AddGiftPersonFormProps {
  /** Names already taken (compared case-insensitively). */
  existingNames: string[];
  onSubmit: (name: string) => void;
  onCancel: () => void;
}

/** Inline "add person" form. Enter saves, Escape cancels. */
export function AddGiftPersonForm({ existingNames, onSubmit, onCancel }: AddGiftPersonFormProps) {
  const id = useId();
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (existingNames.some((n) => n.toLowerCase() === trimmed.toLowerCase())) {
      setError("A person with that name already exists");
      return;
    }
    onSubmit(trimmed);
  };

  return (
    <div className={`${formPanelClass} border-tier-discretionary`}>
      <FormField
        label="Name"
        required
        htmlFor={id}
        hint={error && <p className="text-2xs text-attention">{error}</p>}
      >
        <input
          id={id}
          aria-label="Person name"
          autoFocus
          type="text"
          placeholder="e.g. Mum, Best friend"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
            if (e.key === "Escape") onCancel();
          }}
          className={fieldClass(error)}
        />
      </FormField>
      <FormActions onCancel={onCancel} onSave={submit} saveDisabled={!name.trim()} />
    </div>
  );
}

interface AddGiftEventFormProps {
  onSubmit: (event: CreateGiftEventInput) => void;
  onCancel: () => void;
  className?: string;
}

/** Inline "add event" form: a name, and a fixed date for events shared by everyone. */
export function AddGiftEventForm({ onSubmit, onCancel, className }: AddGiftEventFormProps) {
  const [name, setName] = useState("");
  const [dateType, setDateType] = useState<GiftDateType>("personal");
  const [month, setMonth] = useState("");
  const [day, setDay] = useState("");

  const submit = () => {
    if (!name.trim()) return;
    const payload: CreateGiftEventInput = { name: name.trim(), dateType };
    if (dateType === "shared") {
      payload.dateMonth = parseInt(month, 10);
      payload.dateDay = parseInt(day, 10);
    }
    onSubmit(payload);
  };

  return (
    <div className={cn(formPanelClass, "border-tier-discretionary", className)}>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Name" required className="col-span-2">
          <input
            type="text"
            placeholder="e.g. Halloween, Anniversary"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Event name"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Escape") onCancel();
            }}
            className={fieldClass()}
          />
        </FormField>

        <FormField label="Date type" className="col-span-2">
          <Select value={dateType} onValueChange={(v) => setDateType(v as GiftDateType)}>
            <SelectTrigger aria-label="Date type" className={selectTriggerClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="shared">Same date every year (e.g. Christmas)</SelectItem>
              <SelectItem value="personal">Different per person (e.g. Birthday)</SelectItem>
            </SelectContent>
          </Select>
        </FormField>

        {dateType === "shared" && (
          <>
            <FormField label="Month">
              <Select value={month} onValueChange={setMonth}>
                <SelectTrigger aria-label="Month" className={selectTriggerClass}>
                  <SelectValue placeholder="Month" />
                </SelectTrigger>
                <SelectContent>
                  {MONTHS.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Day">
              <Select value={day} onValueChange={setDay}>
                <SelectTrigger aria-label="Day" className={selectTriggerClass}>
                  <SelectValue placeholder="Day" />
                </SelectTrigger>
                <SelectContent>
                  {daysForMonth(parseInt(month, 10) || 1).map((d) => (
                    <SelectItem key={d.value} value={d.value}>
                      {d.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          </>
        )}
      </div>

      <FormActions onCancel={onCancel} onSave={submit} saveDisabled={!name.trim()} />
    </div>
  );
}
