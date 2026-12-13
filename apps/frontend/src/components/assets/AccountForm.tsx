import { useState, type ReactNode } from "react";
import type { AccountType } from "@finplan/shared";
import { useHouseholdMembers, useSettings } from "../../hooks/useSettings.js";
import { useAllAccounts } from "../../hooks/useAssets.js";
import { FormActions, FormField } from "@/components/common/FormField";
import { fieldClass, formPanelClass } from "@/components/common/formStyles";
import { useFieldErrors } from "@/hooks/useFormFields";
import { useHoldingValue, usePlannedDisposal } from "./holdingFormState";
import { HoldingValueFields, PlannedDisposalFields } from "./HoldingFormFields";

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

type Field = "name" | "rate" | "limit" | "isa" | "member" | "value" | "date";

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
  const holding = useHoldingValue(mode, initialCurrentValue);
  const disposal = usePlannedDisposal(initialDisposedAt, initialDisposalAccountId);
  const { errors, clearError, report } = useFieldErrors<Field>();

  const { data: members } = useHouseholdMembers();
  const { data: settings } = useSettings();
  const { data: allAccounts } = useAllAccounts();
  const targetAccounts = allAccounts.filter((a) => a.id !== accountId);

  const settingKey = GROWTH_RATE_SETTING_KEY[type];
  const defaultRate =
    settingKey && settings ? (settings as Record<string, unknown>)[settingKey] : null;
  const rateLabel =
    defaultRate != null ? `Default: ${String(defaultRate)}%` : "No household default set";

  // Every check runs, so all the field errors show at once.
  function handleSave() {
    const errs: Partial<Record<Field, string>> = {};
    if (!name.trim()) errs.name = "Name is required";

    const parsedRate = growthRatePct !== "" ? parseFloat(growthRatePct) : null;
    if (parsedRate !== null && (isNaN(parsedRate) || parsedRate < 0 || parsedRate > 100)) {
      errs.rate = "Must be between 0 and 100";
    }

    const parsedLimit = type === "Savings" && limitRaw.trim() !== "" ? parseFloat(limitRaw) : null;
    if (parsedLimit !== null && (isNaN(parsedLimit) || parsedLimit < 0)) {
      errs.limit = "Must be a non-negative number";
    }

    if (isISA && !memberId) errs.isa = "ISA accounts must be assigned to a member";
    else if (isISA && type !== "Savings") errs.isa = "Only Savings accounts can be ISAs";
    const parsedIsaContrib = isISA && isaContribRaw.trim() !== "" ? parseFloat(isaContribRaw) : NaN;

    // A pension is inherently individual — it must belong to exactly one member.
    if (type === "Pension" && !memberId) {
      errs.member = "Pension accounts must be assigned to a member";
    }

    const { errors: valueErrors, values } = holding.validate();
    const disposalValid = disposal.validate();
    if (!report({ ...errs, ...valueErrors }) || !disposalValid) return;

    onSave({
      name: name.trim(),
      memberId,
      growthRatePct: parsedRate,
      monthlyContributionLimit: parsedLimit,
      isISA,
      isaYearContribution: parsedIsaContrib >= 0 ? parsedIsaContrib : null,
      ...disposal.values,
      ...values,
    });
  }

  return (
    <div className={`${formPanelClass} border-page-accent`}>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Name" required error={errors.name} className="col-span-2">
          <input
            type="text"
            placeholder={NAME_PLACEHOLDER[type]}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              clearError("name");
            }}
            aria-label="Name"
            className={fieldClass(errors.name)}
          />
        </FormField>

        {/* In edit mode the field corrects the latest balance; dated changes go
            through the history below. */}
        <HoldingValueFields
          mode={mode}
          holding={holding}
          label="Current value"
          ariaLabel="Current value"
          errors={errors}
          onEdit={clearError}
          addHint={
            <p className="col-span-2 -mt-1 text-2xs text-text-muted">
              Optional — leave blank to record later.
            </p>
          }
        />

        <FormField
          label="Assigned to"
          required={type === "Pension"}
          error={errors.member}
          className="col-span-2"
          hint={
            mode === "edit" &&
            type === "Pension" &&
            initialMemberId == null && (
              <p className="-mt-0.5 text-xs text-text-muted">
                A pension belongs to a single person — please choose the member who owns it.
              </p>
            )
          }
        >
          <select
            value={memberId ?? ""}
            onChange={(e) => {
              setMemberId(e.target.value || null);
              clearError("member");
            }}
            aria-label="Assigned to"
            className={fieldClass(errors.member)}
          >
            <option value="">{type === "Pension" ? "Select a member…" : "Household"}</option>
            {members?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.firstName}
              </option>
            ))}
          </select>
        </FormField>

        {settingKey && (
          <FormField
            label="Growth rate override (%)"
            error={errors.rate}
            className="col-span-2"
            hint={
              <p className="text-2xs text-text-muted">
                Leave blank to use household default ({rateLabel})
              </p>
            }
          >
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              max="100"
              value={growthRatePct}
              onChange={(e) => {
                setGrowthRatePct(e.target.value);
                clearError("rate");
              }}
              placeholder={rateLabel}
              aria-label="Growth rate override"
              className={fieldClass(errors.rate)}
            />
          </FormField>
        )}

        {type === "Savings" && (
          <>
            <FormField
              label="Monthly contribution limit (optional)"
              error={errors.limit}
              className="col-span-2"
              hint={
                <p className="text-2xs text-text-muted">
                  The most this account lets you pay in each month. finplan uses this to flag spare
                  capacity and surface higher-rate alternatives.
                </p>
              }
            >
              <input
                type="number"
                inputMode="decimal"
                step="1"
                min="0"
                value={limitRaw}
                onChange={(e) => {
                  setLimitRaw(e.target.value);
                  clearError("limit");
                }}
                placeholder="£0"
                aria-label="Monthly contribution limit"
                className={fieldClass(errors.limit, "font-numeric")}
              />
            </FormField>
            <div className="col-span-2 flex items-center gap-2">
              <input
                type="checkbox"
                id="isISA"
                checked={isISA}
                onChange={(e) => {
                  setIsISA(e.target.checked);
                  clearError("isa");
                }}
                aria-label="Is ISA?"
              />
              <label htmlFor="isISA" className="text-xs text-text-secondary">
                Is ISA?
              </label>
              {errors.isa && <span className="ml-2 text-xs text-attention">{errors.isa}</span>}
            </div>
            {/* The one contribution figure entered on an account form, by design: it is
                what was already paid in this tax year, a starting point for the ISA
                allowance bar, not a recurring contribution. Ongoing contributions still
                come only from Discretionary items linked to the account, which the
                allowance bar forecasts on top of this figure. */}
            {isISA && (
              <div className="col-span-2 flex flex-col gap-1">
                <label htmlFor="isaYearContribution" className="label-chart">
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
                  className={fieldClass(null, "font-numeric")}
                />
                <p className="text-2xs text-text-muted">
                  How much you've already paid into this ISA in the current UK tax year (6 April → 5
                  April).
                </p>
              </div>
            )}
          </>
        )}

        <PlannedDisposalFields disposal={disposal} accounts={targetAccounts} />
      </div>

      {mode === "edit" && historySlot}

      <FormActions
        onCancel={onCancel}
        onDelete={mode === "edit" ? onDeleteRequest : undefined}
        onConfirm={mode === "edit" && isStale ? onConfirm : undefined}
        confirmDisabled={isSavingConfirm}
        onSave={handleSave}
        saveDisabled={isSaving || !name.trim()}
        saveLabel={isSaving ? "Saving…" : "Save"}
      />
    </div>
  );
}
