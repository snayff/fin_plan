import { FREQUENCY_LABELS, NOTES_MAX, type Frequency } from "@finplan/shared";
import { useId, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCreatePeriod, useDeletePeriod, useUpdatePeriod } from "@/hooks/useWaterfall";
import type { TierConfig, TierKey } from "@/config/tiers";
import { LinkedAccountPicker } from "./LinkedAccountPicker";
import { getItemNamePlaceholder } from "./itemNamePlaceholder";
import GhostAddButton from "./GhostAddButton";
import { formatDueDate } from "@/components/waterfall/tierRowFormat";
import { formatMonthYear, formatShortDate, toISODate, todayISO } from "@/utils/dates";
import { useFormatCurrency } from "@/hooks/useFormatCurrency";

const TIER_TO_PERIOD_ITEM_TYPE: Record<TierKey, string> = {
  income: "income_source",
  committed: "committed_item",
  discretionary: "discretionary_item",
};

interface SubcategoryOption {
  id: string;
  name: string;
}

interface MemberOption {
  id: string;
  firstName: string;
}

interface ItemData {
  name: string;
  amount: number;
  spendType: Frequency;
  subcategoryId: string;
  notes: string | null;
  /** Required for income/committed; null for discretionary unless one_off. */
  dueDate: string | null;
  /** References Member.id. null = "Household" (no specific member). */
  memberId: string | null;
  /** Only set when item is in the Savings discretionary subcategory. */
  linkedAccountId?: string | null;
}

interface ItemPeriod {
  id: string;
  startDate: string | Date;
  endDate?: string | Date | null;
  amount: number;
  /** Payment date from this period on; null keeps the item's own dueDate. */
  dueDate?: string | Date | null;
}

interface EditItem extends Omit<ItemData, "dueDate"> {
  id: string;
  lastReviewedAt: Date;
  dueDate: Date | null;
  periods?: ItemPeriod[];
  linkedAccountId?: string | null;
}

type AddModeProps = {
  mode: "add";
  item?: undefined;
  onConfirm?: undefined;
  onDelete?: undefined;
  isStale?: undefined;
};

type EditModeProps = {
  mode: "edit";
  item: EditItem;
  onConfirm: () => void;
  onDelete: () => void;
  isStale: boolean;
};

type Props = (AddModeProps | EditModeProps) & {
  config: TierConfig;
  subcategories: SubcategoryOption[];
  members?: MemberOption[];
  initialSubcategoryId: string;
  onSave: (data: ItemData) => void;
  onCancel: () => void;
  isSaving?: boolean;
};

export default function ItemForm({
  mode,
  item,
  config,
  subcategories,
  members = [],
  initialSubcategoryId,
  onSave,
  onCancel,
  onConfirm,
  onDelete,
  isSaving,
  isStale,
}: Props) {
  const tier = config.tier;
  const formatCurrency = useFormatCurrency();
  const [name, setName] = useState(item?.name ?? "");
  const [amount, setAmount] = useState(item?.amount?.toString() ?? "");
  const [spendType, setSpendType] = useState<Frequency>(item?.spendType ?? "monthly");
  const [subcategoryId, setSubcategoryId] = useState(item?.subcategoryId ?? initialSubcategoryId);
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [dueDate, setDueDate] = useState<string>(() => {
    if (item?.dueDate) return toISODate(item.dueDate);
    return todayISO();
  });
  const [linkedAccountId, setLinkedAccountId] = useState<string | null>(
    item?.linkedAccountId ?? null
  );
  const [memberId, setMemberId] = useState<string | null>(item?.memberId ?? null);
  const [amountError, setAmountError] = useState<string | null>(null);
  const [amountFocused, setAmountFocused] = useState(false);

  const [isAddingPeriod, setIsAddingPeriod] = useState(false);
  const [newPeriodStart, setNewPeriodStart] = useState(() => todayISO());
  const [newPeriodAmount, setNewPeriodAmount] = useState("");
  // Prefilled with the payment date in force today; only sent if changed so an
  // amount-only change keeps following the existing date.
  const currentDueDateValue = item?.dueDate ? toISODate(item.dueDate) : "";
  const [newPeriodDueDate, setNewPeriodDueDate] = useState(currentDueDateValue);

  const periodItemType = TIER_TO_PERIOD_ITEM_TYPE[tier];
  const itemId = item?.id ?? "";
  const createPeriod = useCreatePeriod(periodItemType, itemId);
  const deletePeriod = useDeletePeriod(periodItemType, itemId);
  const updatePeriod = useUpdatePeriod(periodItemType, itemId);

  function resetNewPeriod() {
    setIsAddingPeriod(false);
    setNewPeriodAmount("");
    setNewPeriodStart(todayISO());
    setNewPeriodDueDate(currentDueDateValue);
  }

  // ── End date / expiry ──
  // An item expires when its latest period has an end date that has passed, so
  // both "Set end date" and "Expire now" act on the latest period only.
  const periodsByStart = [...(item?.periods ?? [])].sort(
    (a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
  );
  const latestPeriod = periodsByStart[periodsByStart.length - 1];
  const latestStartISO = latestPeriod ? toISODate(new Date(latestPeriod.startDate)) : "";
  const latestEnd = latestPeriod?.endDate ? new Date(latestPeriod.endDate) : null;
  const todayValue = todayISO();
  const hasEnded = latestEnd !== null && latestEnd <= new Date();
  // A period can only end after it starts, so a period starting today or later
  // (a scheduled change) blocks expiring today.
  const canExpireToday = latestPeriod !== undefined && todayValue > latestStartISO;

  // null = not editing; otherwise the YYYY-MM-DD draft in the end-date input.
  const [endDateDraft, setEndDateDraft] = useState<string | null>(null);
  const endDateDraftError =
    endDateDraft !== null && endDateDraft !== "" && endDateDraft <= latestStartISO
      ? `Must be after ${formatShortDate(latestStartISO)}, when the latest period starts`
      : null;

  async function setLatestEndDate(endDate: Date | null) {
    if (!latestPeriod) return;
    await updatePeriod.mutateAsync({ id: latestPeriod.id, data: { endDate } });
    setEndDateDraft(null);
  }

  const currentSubcategoryName = subcategories.find((s) => s.id === subcategoryId)?.name ?? "";

  // Show the account picker only for Savings subcategory in discretionary tier.
  const isSavingsSubcategory = tier === "discretionary" && currentSubcategoryName === "Savings";

  // Auto-clear linked account if user moves item out of Savings subcategory.
  function handleSubcategoryChange(id: string) {
    const newName = subcategories.find((s) => s.id === id)?.name;
    if (newName !== "Savings") setLinkedAccountId(null);
    setSubcategoryId(id);
  }

  // Discretionary items only need a date for one-off purchases.
  const dueDateRequired = tier === "income" || tier === "committed";
  const showDueDate = dueDateRequired || spendType === "one_off";
  // A period can move the payment date only where the projection schedules
  // recurring payments off it (income + committed, not one-offs).
  const periodCanMoveDueDate = dueDateRequired && spendType !== "one_off";
  const dueDateLabel =
    spendType === "monthly" ||
    spendType === "weekly" ||
    spendType === "quarterly" ||
    spendType === "yearly"
      ? "First payment"
      : "Date";

  const displayAmount =
    !amountFocused && amount
      ? (() => {
          const n = parseFloat(amount);
          return isNaN(n) ? amount : formatCurrency(n);
        })()
      : amount;

  function parseAmount(raw: string): number {
    return parseFloat(raw.replace(/[£,\s]/g, ""));
  }

  function handleSave() {
    const parsed = parseAmount(amount);
    if (!amount || isNaN(parsed) || parsed <= 0) {
      setAmountError("Amount must be greater than 0");
      return;
    }
    setAmountError(null);
    onSave({
      name: name.trim(),
      amount: parsed,
      spendType,
      subcategoryId,
      notes: notes.trim() || null,
      dueDate: showDueDate ? dueDate : null,
      memberId,
      linkedAccountId: isSavingsSubcategory ? linkedAccountId : null,
    });
  }

  // Each visible label is tied to its field (htmlFor/id), so the field's
  // accessible name is exactly the text a sighted or voice-control user sees.
  // Required-field asterisks sit outside the <label> and are aria-hidden; the
  // fields carry aria-required instead.
  const fieldId = useId();
  // Names for the new-period inputs, taken from their visible labels.
  const periodId = useId();
  const ids = {
    name: `${fieldId}-name`,
    amount: `${fieldId}-amount`,
    frequency: `${fieldId}-frequency`,
    dueDate: `${fieldId}-due-date`,
    category: `${fieldId}-category`,
    member: `${fieldId}-member`,
    notes: `${fieldId}-notes`,
  };
  const labelClass = "label-chart";
  const inputClass =
    "rounded-md border border-foreground/10 bg-foreground/[0.04] px-3 py-1.5 text-sm text-text-secondary placeholder:italic placeholder:text-text-muted focus:outline-none focus:border-page-accent/60";

  return (
    <div
      className={[
        "border-t border-foreground/5 bg-foreground/[0.02] py-3 pr-4 flex flex-col gap-3",
        `border-l-2 ${config.borderClass}`,
        "pl-indent",
      ].join(" ")}
    >
      <div className="grid grid-cols-2 gap-3">
        {/* Name */}
        <div className="col-span-2 flex flex-col gap-1">
          <span className={labelClass}>
            <label id={`${ids.name}-label`} htmlFor={ids.name}>
              Name
            </label>{" "}
            <span className="text-text-muted" aria-hidden="true">
              *
            </span>
          </span>
          <input
            id={ids.name}
            aria-labelledby={`${ids.name}-label`}
            type="text"
            placeholder={getItemNamePlaceholder(currentSubcategoryName, tier)}
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-required="true"
            autoFocus={mode === "add"}
            className={`${inputClass} col-span-2`}
          />
        </div>

        {/* Amount */}
        <div className="flex flex-col gap-1">
          <span className={labelClass}>
            <label id={`${ids.amount}-label`} htmlFor={ids.amount}>
              Amount
            </label>{" "}
            <span className="text-text-muted" aria-hidden="true">
              *
            </span>
          </span>
          <input
            id={ids.amount}
            aria-labelledby={`${ids.amount}-label`}
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            value={displayAmount}
            onChange={(e) => {
              setAmount(e.target.value);
              setAmountError(null);
            }}
            onFocus={() => setAmountFocused(true)}
            onBlur={() => setAmountFocused(false)}
            aria-required="true"
            aria-invalid={amountError ? true : undefined}
            className={[
              inputClass,
              "font-numeric",
              amountError ? "border-attention/60 focus:border-attention" : "",
            ].join(" ")}
          />
          {amountError && <p className="-mt-0.5 text-xs text-attention">{amountError}</p>}
        </div>

        {/* Frequency */}
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.frequency} className={labelClass}>
            Frequency
          </label>
          <Select value={spendType} onValueChange={(v) => setSpendType(v as Frequency)}>
            <SelectTrigger
              id={ids.frequency}
              className="h-auto rounded-md border-foreground/10 bg-foreground/[0.04] py-1.5 text-sm focus:ring-page-accent/40"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(FREQUENCY_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Due date */}
        {showDueDate && (
          <div className="col-span-2 flex flex-col gap-1">
            <span className={labelClass}>
              <label id={`${ids.dueDate}-label`} htmlFor={ids.dueDate}>
                {dueDateLabel}
              </label>
              {dueDateRequired && (
                <span className="text-text-muted" aria-hidden="true">
                  {" "}
                  *
                </span>
              )}
            </span>
            <input
              id={ids.dueDate}
              aria-labelledby={`${ids.dueDate}-label`}
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              aria-required={dueDateRequired ? "true" : undefined}
              className={inputClass}
            />
          </div>
        )}

        {/* Category */}
        <div className="col-span-2 flex flex-col gap-1">
          <label htmlFor={ids.category} className={labelClass}>
            Category
          </label>
          <Select value={subcategoryId} onValueChange={handleSubcategoryChange}>
            <SelectTrigger
              id={ids.category}
              className="h-auto rounded-md border-foreground/10 bg-foreground/[0.04] py-1.5 text-sm focus:ring-page-accent/40"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {subcategories.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Linked account — Savings subcategory only */}
        {isSavingsSubcategory && (
          <LinkedAccountPicker value={linkedAccountId} onChange={setLinkedAccountId} />
        )}

        {/* Member */}
        <div className="col-span-2 flex flex-col gap-1">
          <label htmlFor={ids.member} className={labelClass}>
            Assigned to
          </label>
          <Select
            value={memberId ?? "__household__"}
            onValueChange={(v) => setMemberId(v === "__household__" ? null : v)}
          >
            <SelectTrigger
              id={ids.member}
              className="h-auto rounded-md border-foreground/10 bg-foreground/[0.04] py-1.5 text-sm focus:ring-page-accent/40"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__household__">Household</SelectItem>
              {members.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.firstName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Notes */}
        <div className="col-span-2 flex flex-col gap-1">
          <label id={`${ids.notes}-label`} htmlFor={ids.notes} className={labelClass}>
            Notes
          </label>
          <textarea
            id={ids.notes}
            aria-labelledby={`${ids.notes}-label`}
            placeholder="Any details worth remembering"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            maxLength={NOTES_MAX}
            className={`${inputClass} w-full resize-none`}
          />
        </div>

        {/* Period editor — edit mode only */}
        {mode === "edit" && item?.periods && item.periods.length > 0 && (
          <div className="col-span-2 flex flex-col gap-1">
            <span className={labelClass}>Amount history</span>
            <p className="text-xs text-text-tertiary">
              {periodCanMoveDueDate
                ? "Add a period when the amount or payment date changes from a given date."
                : "Add a period when the amount changes from a given date."}
            </p>
            <div className="flex flex-col gap-1">
              {item.periods.map((period) => {
                const now = new Date();
                const startDate = new Date(period.startDate);
                const endDate = period.endDate ? new Date(period.endDate) : null;
                const isCurrent = startDate <= now && (endDate === null || endDate > now);
                const isFuture = startDate > now;
                return (
                  <div
                    key={period.id}
                    className={[
                      "flex items-center gap-3 px-3 py-2 rounded-md border",
                      isCurrent
                        ? "bg-surface-elevated border-surface-elevated-border"
                        : "border-border",
                    ].join(" ")}
                  >
                    <span className="font-numeric text-xs text-text-tertiary min-w-[80px]">
                      {formatMonthYear(startDate)}
                    </span>
                    <span className="font-numeric text-sm text-text-secondary min-w-[70px]">
                      {formatCurrency(period.amount)}
                    </span>
                    {period.dueDate && (
                      <span className="text-xs text-text-tertiary">
                        paid {formatDueDate({ spendType, dueDate: new Date(period.dueDate) })}
                      </span>
                    )}
                    {isCurrent && (
                      <span
                        className={`text-4xs font-semibold uppercase tracking-[0.06em] ${config?.textClass ?? "text-text-secondary"} opacity-70`}
                      >
                        Current
                      </span>
                    )}
                    {isFuture && <span className="label-chart">Scheduled</span>}
                    {period.id === latestPeriod?.id && endDate && (
                      <span className="text-xs text-text-tertiary">
                        {hasEnded ? "ended" : "ends"} {formatShortDate(endDate)}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={deletePeriod.isPending}
                      onClick={async () => {
                        await deletePeriod.mutateAsync(period.id);
                      }}
                      aria-label={`Remove period from ${formatMonthYear(startDate)}`}
                      className="ml-auto text-xs text-text-muted hover:text-destructive transition-colors disabled:opacity-40"
                    >
                      Remove
                    </button>
                  </div>
                );
              })}
            </div>
            {isAddingPeriod ? (
              // The inputs take their names from their visible labels (WCAG 2.5.3,
              // label in name); the group name gives them their context.
              <div
                role="group"
                aria-label="New period"
                className="mt-1 flex flex-wrap items-end gap-2 rounded-md border border-border px-3 py-2"
              >
                <label className="flex flex-col gap-1">
                  <span id={`${periodId}-from`} className={labelClass}>
                    From
                  </span>
                  <input
                    aria-labelledby={`${periodId}-from`}
                    type="date"
                    value={newPeriodStart}
                    onChange={(e) => setNewPeriodStart(e.target.value)}
                    className={`${inputClass} w-[140px] text-xs`}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span id={`${periodId}-amount`} className={labelClass}>
                    New amount
                  </span>
                  <input
                    aria-labelledby={`${periodId}-amount`}
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={newPeriodAmount}
                    onChange={(e) => setNewPeriodAmount(e.target.value)}
                    className={`${inputClass} w-[100px] font-numeric text-xs`}
                  />
                </label>
                {periodCanMoveDueDate && (
                  <label className="flex flex-col gap-1">
                    <span id={`${periodId}-due`} className={labelClass}>
                      Payment date
                    </span>
                    <input
                      aria-labelledby={`${periodId}-due`}
                      type="date"
                      value={newPeriodDueDate}
                      onChange={(e) => setNewPeriodDueDate(e.target.value)}
                      className={`${inputClass} w-[140px] text-xs`}
                    />
                  </label>
                )}
                <button
                  type="button"
                  disabled={
                    createPeriod.isPending ||
                    !newPeriodStart ||
                    isNaN(parseAmount(newPeriodAmount)) ||
                    parseAmount(newPeriodAmount) <= 0
                  }
                  onClick={async () => {
                    const movesDueDate =
                      periodCanMoveDueDate &&
                      newPeriodDueDate !== "" &&
                      newPeriodDueDate !== currentDueDateValue;
                    await createPeriod.mutateAsync({
                      startDate: new Date(newPeriodStart),
                      amount: parseAmount(newPeriodAmount),
                      ...(movesDueDate ? { dueDate: new Date(newPeriodDueDate) } : {}),
                    });
                    resetNewPeriod();
                  }}
                  className="rounded-md bg-page-accent/20 px-2 py-1 text-xs font-medium text-page-accent hover:bg-page-accent/30 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={resetNewPeriod}
                  className="px-1 py-1 text-xs text-text-muted hover:text-text-secondary transition-colors"
                >
                  Cancel
                </button>
              </div>
            ) : endDateDraft !== null ? (
              <div
                role="group"
                aria-label="End date"
                className="mt-1 flex flex-col gap-1 rounded-md border border-border px-3 py-2"
              >
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1">
                    <span id={`${periodId}-ends`} className={labelClass}>
                      Ends on
                    </span>
                    <input
                      aria-labelledby={`${periodId}-ends`}
                      aria-invalid={endDateDraftError !== null}
                      type="date"
                      value={endDateDraft}
                      onChange={(e) => setEndDateDraft(e.target.value)}
                      className={`${inputClass} w-[140px] text-xs`}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={updatePeriod.isPending || !endDateDraft || endDateDraftError !== null}
                    onClick={() => setLatestEndDate(new Date(endDateDraft))}
                    className="rounded-md bg-page-accent/20 px-2 py-1 text-xs font-medium text-page-accent hover:bg-page-accent/30 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Set
                  </button>
                  <button
                    type="button"
                    onClick={() => setEndDateDraft(null)}
                    className="px-1 py-1 text-xs text-text-muted hover:text-text-secondary transition-colors"
                  >
                    Cancel
                  </button>
                </div>
                {endDateDraftError && <p className="text-xs text-attention">{endDateDraftError}</p>}
              </div>
            ) : (
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <GhostAddButton onClick={() => setIsAddingPeriod(true)} label="+ Add period" />
                <div className="ml-auto flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setEndDateDraft(latestEnd ? toISODate(latestEnd) : todayValue)}
                    className="text-xs text-text-muted hover:text-text-secondary transition-colors"
                  >
                    {latestEnd ? "Change end date" : "Set end date"}
                  </button>
                  {latestEnd ? (
                    <button
                      type="button"
                      disabled={updatePeriod.isPending}
                      onClick={() => setLatestEndDate(null)}
                      className="text-xs text-text-muted hover:text-text-secondary transition-colors disabled:opacity-40"
                    >
                      {hasEnded ? "Reactivate" : "Remove end date"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={updatePeriod.isPending || !canExpireToday}
                      onClick={() => setLatestEndDate(new Date(todayValue))}
                      className="text-xs text-text-muted hover:text-destructive transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Expire now
                    </button>
                  )}
                </div>
              </div>
            )}
            {!latestEnd && !canExpireToday && endDateDraft === null && !isAddingPeriod && (
              <p className="text-xs text-text-tertiary">
                The latest period starts {formatShortDate(latestStartISO)}, so it can only end after
                that date.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Actions: Cancel · [spacer] · Delete · Still correct · Save */}
      <div className="flex items-center gap-2" data-testid="form-actions">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-foreground/10 px-3 py-1 text-xs text-text-tertiary hover:bg-foreground/5 transition-colors"
        >
          Cancel
        </button>

        <span className="flex-1" />

        {mode === "edit" && onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="text-xs text-text-muted hover:text-destructive transition-colors"
          >
            Delete
          </button>
        )}
        {mode === "edit" && onConfirm && isStale && (
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-md border border-page-accent/40 bg-page-accent/15 px-3 py-1 text-xs font-medium text-page-accent hover:bg-page-accent/25 transition-colors"
          >
            Still correct ✓
          </button>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving || !name.trim()}
          className={[
            "rounded-md px-3 py-1 text-xs font-medium transition-colors",
            "bg-page-accent/20 text-page-accent hover:bg-page-accent/30",
            "disabled:cursor-not-allowed disabled:opacity-40",
          ].join(" ")}
        >
          Save
        </button>
      </div>
    </div>
  );
}
