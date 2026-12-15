import { useState, type ReactNode } from "react";
import { useHouseholdMembers, useSettings } from "../../hooks/useSettings.js";
import { useAllAccounts } from "../../hooks/useAssets.js";
import { GlossaryTermMarker } from "@/components/help/GlossaryTermMarker";
import type { AssetType } from "@finplan/shared";
import { FormActions, FormField } from "@/components/common/FormField";
import { fieldClass, formPanelClass, inputClass } from "@/components/common/formStyles";
import { useFieldErrors } from "@/hooks/useFormFields";
import { useHoldingValue, usePlannedDisposal } from "./holdingFormState";
import { HoldingValueFields, PlannedDisposalFields } from "./HoldingFormFields";

interface Props {
  mode: "add" | "edit";
  assetType?: AssetType;
  initialName?: string;
  initialMemberId?: string | null;
  initialGrowthRatePct?: number | null;
  initialDisposedAt?: string | null;
  initialDisposalAccountId?: string | null;
  /** Edit mode: the latest recorded valuation, pre-filled so it can be corrected. */
  initialCurrentValue?: number | null;
  /** Edit mode: valuation-history editor rendered above the actions. */
  historySlot?: ReactNode;
  isSaving?: boolean;
  isSavingConfirm?: boolean;
  isStale?: boolean;
  onSave: (data: {
    name: string;
    memberId: string | null;
    growthRatePct: number | null;
    disposedAt: string | null;
    disposalAccountId: string | null;
    initialValue?: number;
    initialValueDate?: string;
    /** Edit mode only — present when the user changed the current valuation. */
    currentValue?: number;
  }) => void;
  onCancel: () => void;
  onDeleteRequest?: () => void;
  onConfirm?: () => void;
}

export function AssetForm({
  mode,
  assetType,
  initialName = "",
  initialMemberId = null,
  initialGrowthRatePct = null,
  initialDisposedAt = null,
  initialDisposalAccountId = null,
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
  const [growthRatePct, setGrowthRatePct] = useState<string>(
    initialGrowthRatePct != null ? String(initialGrowthRatePct) : ""
  );
  const holding = useHoldingValue(mode, initialCurrentValue);
  const disposal = usePlannedDisposal(initialDisposedAt, initialDisposalAccountId);
  const { errors, clearError, report } = useFieldErrors<"name" | "value" | "date">();

  const { data: members } = useHouseholdMembers();
  const { data: settings } = useSettings();
  const { data: accounts } = useAllAccounts();

  const growthRatePlaceholder: string = (() => {
    if (!settings || !assetType) return "e.g. 3.5 or -15";
    const rateMap: Record<AssetType, number> = {
      Property: settings.propertyRatePct ?? 3.5,
      Vehicle: settings.vehicleRatePct ?? -15,
      Other: settings.otherAssetRatePct ?? 0,
    };
    return `Default: ${rateMap[assetType]}`;
  })();

  // Checks run in order and stop at the first failure, so only one error shows.
  function handleSave() {
    if (!report(name.trim() ? {} : { name: "Name is required" })) return;
    if (!disposal.validate()) return;
    const { errors: valueErrors, values } = holding.validate();
    const first = valueErrors.value ? { value: valueErrors.value } : valueErrors;
    if (!report(first)) return;

    onSave({
      name: name.trim(),
      memberId,
      growthRatePct: growthRatePct.trim() === "" ? null : Number(growthRatePct),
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
            placeholder="e.g. Family Home"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              clearError("name");
            }}
            aria-label="Name"
            autoFocus={mode === "add"}
            className={fieldClass(errors.name, "col-span-2")}
          />
        </FormField>

        {/* Assets are recorded at equity — what is owned outright, net of secured
            debt. In edit mode the field corrects the latest valuation; dated
            changes go through the history below. */}
        <HoldingValueFields
          mode={mode}
          holding={holding}
          label={<GlossaryTermMarker entryId="equity-value">Equity value</GlossaryTermMarker>}
          ariaLabel="Equity value"
          required={mode === "add"}
          errors={errors}
          onEdit={clearError}
        />

        <FormField label="Growth rate (% p.a.)" className="col-span-2">
          <input
            type="text"
            inputMode="decimal"
            placeholder={growthRatePlaceholder}
            value={growthRatePct}
            onChange={(e) => setGrowthRatePct(e.target.value)}
            aria-label="Growth rate"
            className={inputClass}
          />
        </FormField>

        <FormField label="Assigned to" className="col-span-2">
          <select
            value={memberId ?? ""}
            onChange={(e) => setMemberId(e.target.value || null)}
            aria-label="Assigned to"
            className={inputClass}
          >
            <option value="">Household</option>
            {members?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.firstName}
              </option>
            ))}
          </select>
        </FormField>

        <PlannedDisposalFields disposal={disposal} accounts={accounts} />
      </div>

      {mode === "edit" && historySlot}

      <FormActions
        onCancel={onCancel}
        onDelete={mode === "edit" ? onDeleteRequest : undefined}
        onConfirm={mode === "edit" && isStale ? onConfirm : undefined}
        confirmDisabled={isSavingConfirm}
        onSave={handleSave}
        saveDisabled={isSaving || !name.trim()}
      />
    </div>
  );
}
