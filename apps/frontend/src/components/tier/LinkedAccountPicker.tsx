import { useId } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { holdingHooks } from "@/hooks/useAssets";
import { FormField } from "@/components/common/FormField";
import { selectTriggerClass } from "@/components/common/formStyles";

interface Props {
  value: string | null | undefined;
  onChange: (accountId: string | null) => void;
}

const NONE_VALUE = "__none__";

export function LinkedAccountPicker({ value, onChange }: Props) {
  const { data: savingsAccounts = [] } = holdingHooks.account.useByType("Savings");
  const triggerId = useId();

  return (
    <FormField label="Link to account" htmlFor={triggerId} className="col-span-2">
      <Select
        value={value ?? NONE_VALUE}
        onValueChange={(v) => onChange(v === NONE_VALUE ? null : v)}
      >
        <SelectTrigger id={triggerId} className={selectTriggerClass}>
          <SelectValue placeholder="None — no account linked" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE_VALUE}>
            <span className="text-text-muted italic">None</span>
          </SelectItem>

          {savingsAccounts.length === 0 && (
            <div className="px-3 py-2 text-xs text-text-muted italic">
              No savings accounts found
            </div>
          )}

          {savingsAccounts.map((a) => (
            <SelectItem key={a.id} value={a.id}>
              {a.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FormField>
  );
}
