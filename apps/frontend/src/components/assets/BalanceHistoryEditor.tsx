import { useState } from "react";
import { formatCurrency } from "@/utils/format";
import {
  useAddBalanceEntry,
  useBalanceHistory,
  useDeleteBalanceEntry,
} from "../../hooks/useAssets.js";
import {
  inputClass,
  parseCurrency,
  rowCancelButtonClass,
  rowSaveButtonClass,
} from "@/components/common/formStyles";

interface Props {
  kind: "asset" | "account";
  ownerId: string;
  showPence: boolean;
}

function todayISO(): string {
  return new Date().toISOString().split("T")[0]!;
}

function formatEntryDate(date: string): string {
  return new Date(date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Valuation history inside an asset/account Edit form — the counterpart of the
 * waterfall "Amount history" period editor. Lists every recorded valuation
 * (newest first), lets the user remove one, or add a dated valuation.
 */
export function BalanceHistoryEditor({ kind, ownerId, showPence }: Props) {
  const { data: entries, isLoading } = useBalanceHistory(kind, ownerId);
  const addEntry = useAddBalanceEntry(kind, ownerId);
  const deleteEntry = useDeleteBalanceEntry(kind, ownerId);

  const [isAdding, setIsAdding] = useState(false);
  const [newDate, setNewDate] = useState(todayISO());
  const [newValue, setNewValue] = useState("");

  function resetAdd() {
    setIsAdding(false);
    setNewDate(todayISO());
    setNewValue("");
  }

  const parsedNew = parseCurrency(newValue);
  const canAdd = !addEntry.isPending && newDate !== "" && newDate <= todayISO() && parsedNew > 0;

  return (
    <div className="flex flex-col gap-1">
      <span className="label-chart">Valuation history</span>
      <p className="text-xs text-text-tertiary">
        Add a valuation when the value changes, or remove one recorded in error.
      </p>

      {isLoading ? (
        <div className="h-9 animate-pulse rounded-md bg-foreground/[0.04]" />
      ) : !entries || entries.length === 0 ? (
        <p className="text-xs italic text-text-muted">No valuations recorded yet</p>
      ) : (
        <ul className="flex flex-col gap-1" aria-label="Valuation history">
          {entries.map((entry, index) => {
            const isLatest = index === 0;
            const label = formatEntryDate(entry.date);
            return (
              <li
                key={entry.id}
                className={[
                  "flex items-center gap-3 px-3 py-2 rounded-md border",
                  isLatest ? "bg-surface-elevated border-surface-elevated-border" : "border-border",
                ].join(" ")}
              >
                <span className="font-numeric text-xs text-text-tertiary min-w-[90px]">
                  {label}
                </span>
                <span className="font-numeric text-sm text-text-secondary min-w-[70px]">
                  {formatCurrency(entry.value, showPence)}
                </span>
                {isLatest && (
                  <span className="text-4xs font-semibold uppercase tracking-[0.06em] text-page-accent opacity-70">
                    Current
                  </span>
                )}
                <button
                  type="button"
                  disabled={deleteEntry.isPending}
                  onClick={() => deleteEntry.mutate(entry.id)}
                  aria-label={`Remove valuation from ${label}`}
                  className="ml-auto text-xs text-text-muted hover:text-destructive transition-colors disabled:opacity-40"
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {isAdding ? (
        <div className="mt-1 flex flex-wrap items-end gap-2 rounded-md border border-border px-3 py-2">
          <label className="flex flex-col gap-1">
            <span className="label-chart">As of</span>
            <input
              type="date"
              max={todayISO()}
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              aria-label="New valuation date"
              className={`${inputClass} w-[140px] text-xs`}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="label-chart">Value</span>
            <input
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              value={newValue}
              onChange={(e) => setNewValue(e.target.value)}
              aria-label="New valuation value"
              className={`${inputClass} w-[110px] font-numeric text-xs`}
            />
          </label>
          <button
            type="button"
            disabled={!canAdd}
            onClick={async () => {
              try {
                await addEntry.mutateAsync({ value: parsedNew, date: newDate });
                resetAdd();
              } catch {
                // error handled by mutation onError (toast)
              }
            }}
            className={rowSaveButtonClass}
          >
            Add
          </button>
          <button type="button" onClick={resetAdd} className={rowCancelButtonClass}>
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setIsAdding(true)}
          className="self-start text-xs text-text-tertiary hover:text-text-secondary transition-colors"
        >
          + Add valuation
        </button>
      )}
    </div>
  );
}
