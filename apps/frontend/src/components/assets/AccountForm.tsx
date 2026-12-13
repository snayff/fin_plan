import { useState, type ReactNode } from "react";
import type { AccountType } from "@finplan/shared";
import { useHouseholdMembers, useSettings } from "../../hooks/useSettings.js";
import { useAllAccounts } from "../../hooks/useAssets.js";
import { isoDateOnly, todayISO } from "@/utils/dates";
import { useFormatCurrency } from "@/hooks/useFormatCurrency";

const GROWTH_RATE_SETTING_KEY: Partial<
  Record<AccountType, "currentRatePct" | "savingsRatePct" | "investmentRatePct" | "pensionRatePct">
> = {
  Current: "currentRatePct",
  Savings: "savingsRatePct",
  StocksAndShares: "investmentRatePct",
  Pension: "pensionRatePct",
};

const NAME_PLACEHOLDER: Record<AccountType, string> = {
  Current: "e.g. Barclays Current",
  Savings: "e.g. Marcus Easy Access",
  StocksAndShares: "e.g. Vanguard S&S ISA",
  Pension: "e.g. Vanguard SIPP",
  Other: "e.g. Premium Bonds, Crypto Wallet",
};

interface Props {
  mode: "add" | "edit";
  type: AccountType;
  /** When editing, the id of THIS account so we can exclude it from disposal-target picker. */
  accountId?: string;
  initialName?: string;
  initialMemberId?: string | null;
  initialGrowthRatePct?: number | null;
  initialMonthlyContributionLimit?: number | null;
  initialDisposedAt?: string | null;
  initialDisposalAccountId?: string | null;
  initialIsISA?: boolean;
  initialIsaYearContribution?: number | null;
  /** Edit mode: the latest recorded balance, pre-filled so it can be corrected. */
  initialCurrentValue?: number | null;
  /** Edit mode: balance-history editor rendered above the actions. */
  historySlot?: ReactNode;
  isSaving?: boolean;
  isSavingConfirm?: boolean;
  isStale?: boolean;
  onSave: (data: {
    name: string;
    memberId: string | null;
    growthRatePct: number | null;
    monthlyContributionLimit: number | null;
    isISA?: boolean;
    isaYearContribution?: number | null;
    disposedAt: string | null;
    disposalAccountId: string | null;
    initialValue?: number;
    initialValueDate?: string;
    /** Edit mode only — present when the user changed the current balance. */
    currentValue?: number;
  }) => void;
  onCancel: () => void;
  onDeleteRequest?: () => void;
  onConfirm?: () => void;
}

const labelClass = "label-chart";
const inputClass =
  "rounded-md border border-foreground/10 bg-foreground/[0.04] px-3 py-1.5 text-sm text-text-secondary placeholder:italic placeholder:text-text-muted focus:outline-none focus:border-page-accent/60";

export function AccountForm({
  mode,
  type,
  accountId,
  initialName = "",
  initialMemberId = null,
  initialGrowthRatePct = null,
  initialMonthlyContributionLimit = null,
  initialDisposedAt = null,
  initialDisposalAccountId = null,
  initialIsISA,
  initialIsaYearContribution,
  initialCurrentValue = null,
  historySlot,
  isSaving,
  isSavingConfirm,
  isStale,
  onSave,
  onCancel,
  onDeleteRequest,
  onConfirm,
}: Props) {
  const [name, setName] = useState(initialName);
  const [memberId, setMemberId] = useState<string | null>(initialMemberId);
  const [growthRatePct, setGrowthRatePct] = useState(
    initialGrowthRatePct != null ? initialGrowthRatePct.toString() : ""
  );
  const [limitRaw, setLimitRaw] = useState(
    initialMonthlyContributionLimit != null ? initialMonthlyContributionLimit.toString() : ""
  );
  const [isISA, setIsISA] = useState(initialIsISA ?? false);
  const [isaContribRaw, setIsaContribRaw] = useState(
    initialIsaYearContribution != null ? initialIsaYearContribution.toString() : ""
  );
  const [isaError, setIsaError] = useState<string | null>(null);
  const [initialValue, setInitialValue] = useState<string>(
    mode === "edit" && initialCurrentValue != null ? String(initialCurrentValue) : ""
  );
  const [valueError, setValueError] = useState<string | null>(null);
  const [initialValueDate, setInitialValueDate] = useState<string>(todayISO());
  const [valueFocused, setValueFocused] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [rateError, setRateError] = useState<string | null>(null);
  const [limitError, setLimitError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [memberError, setMemberError] = useState<string | null>(null);

  // Disposal state
  const [disposalOpen, setDisposalOpen] = useState<boolean>(initialDisposedAt != null);
  const [disposedAt, setDisposedAt] = useState<string>(isoDateOnly(initialDisposedAt));
  const [disposalAccountId, setDisposalAccountId] = useState<string | null>(
    initialDisposalAccountId
  );
  const [disposalError, setDisposalError] = useState<string | null>(null);

  const { data: members } = useHouseholdMembers();
  const { data: settings } = useSettings();
  const { data: allAccounts } = useAllAccounts();
  const formatCurrency = useFormatCurrency();
  const targetAccounts = allAccounts.filter((a) => a.id !== accountId);

  const displayValue =
    !valueFocused && initialValue
      ? (() => {
          const n = parseFloat(initialValue.replace(/[£,\s]/g, ""));
          return isNaN(n) ? initialValue : formatCurrency(n);
        })()
      : initialValue;

  function parseValue(raw: string): number {
    return parseFloat(raw.replace(/[£,\s]/g, ""));
  }

  const settingKey = GROWTH_RATE_SETTING_KEY[type];
  const defaultRate =
    settingKey && settings ? (settings as Record<string, unknown>)[settingKey] : null;
  const rateLabel =
    defaultRate != null ? `Default: ${String(defaultRate)}%` : "No household default set";

  function handleSave() {
    let valid = true;

    if (!name.trim()) {
      setNameError("Name is required");
      valid = false;
    } else {
      setNameError(null);
    }

    const parsedRate = growthRatePct !== "" ? parseFloat(growthRatePct) : null;
    if (parsedRate !== null && (isNaN(parsedRate) || parsedRate < 0 || parsedRate > 100)) {
      setRateError("Must be between 0 and 100");
      valid = false;
    } else {
      setRateError(null);
    }

    let parsedLimit: number | null = null;
    if (type === "Savings" && limitRaw.trim() !== "") {
      const n = parseFloat(limitRaw);
      if (isNaN(n) || n < 0) {
        setLimitError("Must be a non-negative number");
        valid = false;
      } else {
        parsedLimit = n;
      }
    }

    // Disposal validation: a proceeds account needs a date; a date alone just closes the item.
    const dateSet = disposalOpen && disposedAt.trim() !== "";
    const acctSet = disposalOpen && disposalAccountId != null && disposalAccountId !== "";
    if (acctSet && !dateSet) {
      setDisposalError("Set a disposal date, or clear the proceeds account.");
      valid = false;
    } else {
      setDisposalError(null);
    }

    if (isISA) {
      if (!memberId) {
        setIsaError("ISA accounts must be assigned to a member");
        valid = false;
      } else if (type !== "Savings") {
        setIsaError("Only Savings accounts can be ISAs");
        valid = false;
      } else {
        setIsaError(null);
      }
    } else {
      setIsaError(null);
    }
    let parsedIsaContrib: number | null = null;
    if (isISA && isaContribRaw.trim() !== "") {
      const n = parseFloat(isaContribRaw);
      if (!isNaN(n) && n >= 0) parsedIsaContrib = n;
    }

    // A pension is inherently individual — it must belong to exactly one member.
    if (type === "Pension" && !memberId) {
      setMemberError("Pension accounts must be assigned to a member");
      valid = false;
    } else {
      setMemberError(null);
    }

    const parsedValue = initialValue.trim() === "" ? undefined : parseValue(initialValue);
    const hasInitialValue = mode === "add" && parsedValue !== undefined && !isNaN(parsedValue);

    // An opening value must be positive; an edited value may be corrected to £0.
    const minValue = mode === "add" ? 0.01 : 0;
    if (parsedValue !== undefined && (isNaN(parsedValue) || parsedValue < minValue)) {
      setValueError(mode === "add" ? "Value must be greater than 0" : "Value must be 0 or more");
      valid = false;
    } else {
      setValueError(null);
    }
    const valueChanged =
      mode === "edit" && parsedValue !== undefined && parsedValue !== initialCurrentValue;

    // Initial-value date only applies when an opening value is being recorded.
    if (hasInitialValue && initialValueDate > todayISO()) {
      setDateError("Date cannot be in the future");
      valid = false;
    } else {
      setDateError(null);
    }

    if (!valid) return;
    onSave({
      name: name.trim(),
      memberId,
      growthRatePct: parsedRate,
      monthlyContributionLimit: parsedLimit,
      isISA,
      isaYearContribution: parsedIsaContrib,
      disposedAt: dateSet ? disposedAt : null,
      disposalAccountId: acctSet ? disposalAccountId : null,
      ...(hasInitialValue ? { initialValue: parsedValue, initialValueDate } : {}),
      ...(valueChanged ? { currentValue: parsedValue } : {}),
    });
  }

  return (
    <div className="border-t border-foreground/5 bg-foreground/[0.02] py-3 pr-4 flex flex-col gap-3 border-l-2 border-page-accent pl-indent">
      <div className="grid grid-cols-2 gap-3">
        {/* Name */}
        <div className="col-span-2 flex flex-col gap-1">
          <span className={labelClass}>
            Name <span className="text-text-muted">*</span>
          </span>
          <input
            type="text"
            placeholder={NAME_PLACEHOLDER[type]}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setNameError(null);
            }}
            aria-label="Name"
            className={[inputClass, nameError ? "border-attention/60" : ""].join(" ")}
          />
          {nameError && <p className="-mt-0.5 text-xs text-attention">{nameError}</p>}
        </div>

        {/* Current value (+ as-of date when adding). In edit mode the field corrects the
            latest balance; dated changes go through the history below. */}
        <div className={["flex flex-col gap-1", mode === "edit" ? "col-span-2" : ""].join(" ")}>
          <span className={labelClass}>Current value</span>
          <input
            type="text"
            inputMode="decimal"
            placeholder="£0.00"
            value={displayValue}
            onChange={(e) => {
              setInitialValue(e.target.value);
              setValueError(null);
            }}
            onFocus={() => setValueFocused(true)}
            onBlur={() => setValueFocused(false)}
            aria-label="Current value"
            className={[inputClass, "font-numeric", valueError ? "border-attention/60" : ""].join(
              " "
            )}
          />
          {valueError && <p className="-mt-0.5 text-xs text-attention">{valueError}</p>}
        </div>
        {mode === "add" && (
          <>
            <div className="flex flex-col gap-1">
              <span className={labelClass}>As of</span>
              <input
                type="date"
                max={todayISO()}
                value={initialValueDate}
                onChange={(e) => {
                  setInitialValueDate(e.target.value);
                  setDateError(null);
                }}
                aria-label="Initial value date"
                className={[inputClass, dateError ? "border-attention/60" : ""].join(" ")}
              />
              {dateError && <p className="-mt-0.5 text-xs text-attention">{dateError}</p>}
            </div>
            <p className="col-span-2 -mt-1 text-2xs text-text-muted">
              Optional — leave blank to record later.
            </p>
          </>
        )}

        {/* Assigned to */}
        <div className="col-span-2 flex flex-col gap-1">
          <span className={labelClass}>
            Assigned to {type === "Pension" && <span className="text-text-muted">*</span>}
          </span>
          <select
            value={memberId ?? ""}
            onChange={(e) => {
              setMemberId(e.target.value || null);
              setMemberError(null);
            }}
            aria-label="Assigned to"
            className={[inputClass, memberError ? "border-attention/60" : ""].join(" ")}
          >
            <option value="">{type === "Pension" ? "Select a member…" : "Household"}</option>
            {members?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.firstName}
              </option>
            ))}
          </select>
          {memberError && <p className="-mt-0.5 text-xs text-attention">{memberError}</p>}
          {!memberError && mode === "edit" && type === "Pension" && initialMemberId == null && (
            <p className="-mt-0.5 text-xs text-text-muted">
              A pension belongs to a single person — please choose the member who owns it.
            </p>
          )}
        </div>

        {/* Growth rate override */}
        {settingKey && (
          <div className="col-span-2 flex flex-col gap-1">
            <span className={labelClass}>Growth rate override (%)</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              max="100"
              value={growthRatePct}
              onChange={(e) => {
                setGrowthRatePct(e.target.value);
                setRateError(null);
              }}
              placeholder={rateLabel}
              aria-label="Growth rate override"
              className={[inputClass, rateError ? "border-attention/60" : ""].join(" ")}
            />
            {rateError ? (
              <p className="-mt-0.5 text-xs text-attention">{rateError}</p>
            ) : (
              <p className="text-2xs text-text-muted">
                Leave blank to use household default ({rateLabel})
              </p>
            )}
          </div>
        )}

        {type === "Savings" && (
          <>
            <div className="col-span-2 flex flex-col gap-1">
              <span className={labelClass}>Monthly contribution limit (optional)</span>
              <input
                type="number"
                inputMode="decimal"
                step="1"
                min="0"
                value={limitRaw}
                onChange={(e) => {
                  setLimitRaw(e.target.value);
                  setLimitError(null);
                }}
                placeholder="£0"
                aria-label="Monthly contribution limit"
                className={[
                  inputClass,
                  "font-numeric",
                  limitError ? "border-attention/60" : "",
                ].join(" ")}
              />
              {limitError ? (
                <p className="-mt-0.5 text-xs text-attention">{limitError}</p>
              ) : (
                <p className="text-2xs text-text-muted">
                  The most this account lets you pay in each month. finplan uses this to flag spare
                  capacity and surface higher-rate alternatives.
                </p>
              )}
            </div>
            <div className="col-span-2 flex items-center gap-2">
              <input
                type="checkbox"
                id="isISA"
                checked={isISA}
                onChange={(e) => {
                  setIsISA(e.target.checked);
                  setIsaError(null);
                }}
                aria-label="Is ISA?"
              />
              <label htmlFor="isISA" className="text-xs text-text-secondary">
                Is ISA?
              </label>
              {isaError && <span className="ml-2 text-xs text-attention">{isaError}</span>}
            </div>
            {/* The one contribution figure entered on an account form, by design: it is
                what was already paid in this tax year, a starting point for the ISA
                allowance bar, not a recurring contribution. Ongoing contributions still
                come only from Discretionary items linked to the account, which the
                allowance bar forecasts on top of this figure. */}
            {isISA && (
              <div className="col-span-2 flex flex-col gap-1">
                <label htmlFor="isaYearContribution" className={labelClass}>
                  ISA contribution this tax year
                </label>
                <input
                  id="isaYearContribution"
                  type="number"
                  inputMode="decimal"
                  step="1"
                  min="0"
                  value={isaContribRaw}
                  onChange={(e) => setIsaContribRaw(e.target.value)}
                  placeholder="£0"
                  aria-label="ISA contribution this tax year"
                  className={[inputClass, "font-numeric"].join(" ")}
                />
                <p className="text-2xs text-text-muted">
                  How much you've already paid into this ISA in the current UK tax year (6 April → 5
                  April).
                </p>
              </div>
            )}
          </>
        )}

        {/* Planned disposal — collapsible */}
        <div className="col-span-2 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !disposalOpen;
              setDisposalOpen(next);
              if (!next) {
                setDisposedAt("");
                setDisposalAccountId(null);
                setDisposalError(null);
              }
            }}
            className="self-start text-xs text-text-tertiary hover:text-text-secondary transition-colors"
            aria-expanded={disposalOpen}
          >
            {disposalOpen ? "− Planned disposal" : "+ Planned disposal"}
          </button>

          {disposalOpen && (
            <div className="grid grid-cols-2 gap-3 pl-1">
              <div className="flex flex-col gap-1">
                <span className={labelClass}>Disposal date</span>
                <input
                  type="date"
                  value={disposedAt}
                  onChange={(e) => {
                    setDisposedAt(e.target.value);
                    setDisposalError(null);
                  }}
                  aria-label="Disposal date"
                  className={inputClass}
                />
              </div>
              <div className="flex flex-col gap-1">
                <span className={labelClass}>Proceeds go to</span>
                <select
                  value={disposalAccountId ?? ""}
                  onChange={(e) => {
                    setDisposalAccountId(e.target.value || null);
                    setDisposalError(null);
                  }}
                  aria-label="Proceeds go to"
                  className={inputClass}
                >
                  <option value="">None — just close</option>
                  {targetAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.type})
                    </option>
                  ))}
                </select>
              </div>
              {disposalError && (
                <p className="col-span-2 -mt-1 text-xs text-attention">{disposalError}</p>
              )}
            </div>
          )}
        </div>
      </div>

      {mode === "edit" && historySlot}

      {/* Actions */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-foreground/10 px-3 py-1 text-xs text-text-tertiary hover:bg-foreground/5 transition-colors"
        >
          Cancel
        </button>

        <span className="flex-1" />

        {mode === "edit" && onDeleteRequest && (
          <button
            type="button"
            onClick={onDeleteRequest}
            className="text-xs text-text-muted hover:text-destructive transition-colors"
          >
            Delete
          </button>
        )}
        {mode === "edit" && onConfirm && isStale && (
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSavingConfirm}
            className="rounded-md border border-page-accent/40 bg-page-accent/15 px-3 py-1 text-xs font-medium text-page-accent hover:bg-page-accent/25 transition-colors disabled:opacity-40"
          >
            Still correct ✓
          </button>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving || !name.trim()}
          className="rounded-md px-3 py-1 text-xs font-medium transition-colors bg-page-accent/20 text-page-accent hover:bg-page-accent/30 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isSaving ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}
