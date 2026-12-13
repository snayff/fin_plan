import { useState } from "react";
import { useAllAccounts } from "@/hooks/useAssets";
import { useFormatCurrency } from "@/hooks/useFormatCurrency";
import { todayISO } from "@/utils/dates";
import { FormActions, FormField } from "@/components/common/FormField";
import { fieldClass, inputClass } from "@/components/common/formStyles";

interface Props {
  itemKind: "asset" | "account";
  itemId: string;
  currentBalance: number;
  isSaving?: boolean;
  onConfirm: (data: { date: string; transferToAccountId: string | null }) => void;
  onCancel: () => void;
}

/**
 * Closing keeps the item and its balance history; it just moves it to the
 * disposed list. Assets must already be at £0. Accounts with money in them are
 * asked whether to transfer it to another account as part of closing.
 */
export function CloseItemInlineForm({
  itemKind,
  itemId,
  currentBalance,
  isSaving,
  onConfirm,
  onCancel,
}: Props) {
  const { data: accounts } = useAllAccounts();
  const formatCurrency = useFormatCurrency();
  const [date, setDate] = useState(todayISO());
  const [transferTo, setTransferTo] = useState<string>("");
  const [dateError, setDateError] = useState<string | null>(null);

  const hasBalance = currentBalance !== 0;
  const blockedAsset = itemKind === "asset" && hasBalance;
  const canTransfer = itemKind === "account" && currentBalance > 0;
  const targets = accounts.filter((a) => a.id !== itemId);

  function handleConfirm() {
    if (!date || date > todayISO()) {
      setDateError("Date cannot be in the future");
      return;
    }
    setDateError(null);
    onConfirm({ date, transferToAccountId: canTransfer && transferTo ? transferTo : null });
  }

  return (
    <div className="flex flex-col gap-3 pt-1">
      {blockedAsset ? (
        <p className="text-xs text-attention">
          An asset can only be closed once its value is £0. Record a £0 balance first (for example
          after it has been sold), then close it.
        </p>
      ) : (
        <p className="text-xs text-text-tertiary">
          Closing keeps the balance history and moves this {itemKind} to Disposed.
          {itemKind === "account" && hasBalance
            ? ` Its remaining ${formatCurrency(currentBalance)} will be set to £0.`
            : ""}
        </p>
      )}

      {!blockedAsset && (
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Closed on" error={dateError}>
            <input
              type="date"
              max={todayISO()}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setDateError(null);
              }}
              aria-label="Close date"
              className={fieldClass(dateError)}
            />
          </FormField>

          {canTransfer && (
            <FormField label="Transfer balance to">
              <select
                value={transferTo}
                onChange={(e) => setTransferTo(e.target.value)}
                aria-label="Transfer balance to"
                className={inputClass}
              >
                <option value="">No transfer</option>
                {targets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.type})
                  </option>
                ))}
              </select>
            </FormField>
          )}
        </div>
      )}

      <FormActions
        onCancel={onCancel}
        onSave={blockedAsset ? undefined : handleConfirm}
        saveDisabled={isSaving}
        saveLabel={isSaving ? "Closing…" : "Close"}
      />
    </div>
  );
}
