import type { WaterfallTier } from "@finplan/shared";
import { splitMonthly } from "@finplan/shared";
import { useState } from "react";
import { formatCurrency } from "@/utils/format";
import { InfoTip } from "@/components/ui/InfoTip";
import { SubcategoryGroup } from "./SubcategoryGroup";
import { AddSubcategoryButton } from "./AddSubcategoryButton";
import type { TierItemRow } from "@/hooks/useWaterfall";

interface SubcategoryRow {
  id: string;
  name: string;
  sortOrder: number;
}

interface Member {
  id: string;
  firstName: string;
  name: string;
}

interface Props {
  tier: WaterfallTier;
  subcategories: SubcategoryRow[];
  items: TierItemRow[];
  members: Member[];
  total: number;
  showPence: boolean;
  onCreateSubcategory: (name: string) => Promise<unknown>;
  onSaveName: (id: string, name: string) => Promise<unknown>;
  onSaveAmount: (id: string, amount: number) => Promise<unknown>;
  onDeleteItem: (id: string) => Promise<unknown>;
}

const TIER_META: Record<WaterfallTier, { label: string; colorClass: string }> = {
  income: { label: "INCOME", colorClass: "text-tier-income" },
  committed: { label: "COMMITTED", colorClass: "text-tier-committed" },
  discretionary: {
    label: "DISCRETIONARY",
    colorClass: "text-tier-discretionary",
  },
};

export function WaterfallTierTable({
  tier,
  subcategories,
  items,
  members,
  total,
  showPence,
  onCreateSubcategory,
  onSaveName,
  onSaveAmount,
  onDeleteItem,
}: Props) {
  const meta = TIER_META[tier];
  const [draftsBySub, setDraftsBySub] = useState<Record<string, string[]>>({});

  const handleAddDraft = (subcategoryId: string) => {
    const draftId = `draft-${Date.now()}`;
    setDraftsBySub((prev) => ({
      ...prev,
      [subcategoryId]: [...(prev[subcategoryId] ?? []), draftId],
    }));
  };
  const isEmpty = items.length === 0 && subcategories.length === 0;

  const orphanItems = items.filter((i) => !subcategories.some((s) => s.id === i.subcategoryId));

  const makeDraftItems = (subcategoryId: string): Array<TierItemRow & { isDraft: true }> =>
    (draftsBySub[subcategoryId] ?? []).map((draftId) => ({
      id: draftId,
      name: "",
      amount: 0,
      spendType: "monthly" as const,
      subcategoryId,
      notes: null,
      dueDate: null,
      memberId: null,
      lastReviewedAt: new Date(),
      createdAt: new Date(),
      sortOrder: 9999,
      isDraft: true as const,
    }));

  const groupedKnown = subcategories.map((s) => ({
    subcategory: { id: s.id, name: s.name, sortOrder: s.sortOrder },
    items: [...items.filter((i) => i.subcategoryId === s.id), ...makeDraftItems(s.id)],
  }));
  const groupTotals = allocateGroupTotals(
    [...groupedKnown.map((g) => g.items), ...(orphanItems.length > 0 ? [orphanItems] : [])],
    total
  );

  return (
    <section
      id={tier}
      className="rounded-lg border border-foreground/8 bg-foreground/[0.015]"
      data-testid={`waterfall-tier-${tier}`}
    >
      {/* Tier header */}
      <div className="flex items-baseline justify-between border-b border-foreground/5 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className={`inline-block h-2 w-2 rounded-full bg-tier-${tier}`} />
          <h3
            className={`font-heading text-sm font-bold uppercase tracking-widest ${meta.colorClass}`}
          >
            {meta.label}
          </h3>
        </div>
        <span className="font-numeric tabular-nums text-sm text-text-secondary">
          {formatCurrency(total, showPence)}/mo
        </span>
      </div>

      {isEmpty ? (
        <div className="space-y-1.5 p-4">
          {[0.5, 0.25, 0.12].map((op, i) => (
            <div
              key={i}
              data-testid="ghost-skeleton-row"
              className="h-6 rounded bg-foreground/10"
              style={{ opacity: op }}
            />
          ))}
        </div>
      ) : (
        <table className="w-full text-sm">
          <thead className="label-chart">
            <tr className="border-b border-foreground/5">
              <th className="px-3 py-2 text-left font-heading font-semibold">Name</th>
              {tier === "income" && (
                <th className="px-2 py-2 text-left font-heading font-semibold">Type</th>
              )}
              <th className="px-2 py-2 text-left font-heading font-semibold">Cadence</th>
              <th className="px-2 py-2 text-left font-heading font-semibold">Due</th>
              <th className="px-2 py-2 text-left font-heading font-semibold">Assigned to</th>
              <th className="px-3 py-2 text-right font-heading font-semibold">Amount</th>
              <th className="px-2 py-2 text-right font-heading font-semibold">
                <InfoTip
                  text="Monthly equivalent — each item's amount converted to a monthly figure (annual ÷ 12, weekly × 52 ÷ 12, etc.) so different cadences can be compared on the same scale."
                  side="top"
                >
                  /month
                </InfoTip>
              </th>
              <th className="w-8" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {groupedKnown.map(({ subcategory, items: groupItems }, i) => (
              <SubcategoryGroup
                key={subcategory.id}
                tier={tier}
                subcategory={subcategory}
                items={groupItems}
                members={members}
                showPence={showPence}
                total={groupTotals[i]}
                onAddDraft={handleAddDraft}
                onDeleteItem={onDeleteItem}
                onSaveName={onSaveName}
                onSaveAmount={onSaveAmount}
              />
            ))}
            {orphanItems.length > 0 && (
              <SubcategoryGroup
                tier={tier}
                subcategory={{
                  id: "__uncategorised__",
                  name: "Uncategorised",
                  sortOrder: 999,
                }}
                items={orphanItems}
                members={members}
                showPence={showPence}
                total={groupTotals[groupedKnown.length]}
                onAddDraft={handleAddDraft}
                onDeleteItem={onDeleteItem}
                onSaveName={onSaveName}
                onSaveAmount={onSaveAmount}
              />
            )}
          </tbody>
        </table>
      )}

      <div className="border-t border-foreground/5 px-3 py-2">
        <AddSubcategoryButton onCreate={onCreateSubcategory} />
      </div>
    </section>
  );
}

/**
 * Each subcategory's monthly total, allocated by largest remainder so the
 * group totals add up exactly to the tier total in the header.
 *
 * The tier total comes from the summary, rounded once; the groups' unrounded
 * sums normally round to the same figure (at most a penny or two apart, where
 * the summary rounds its parts first). If they are further apart the two
 * queries are momentarily out of step (for example mid-refetch after an edit),
 * so each group rounds against its own sum rather than smearing the gap.
 */
function allocateGroupTotals(
  groups: readonly (readonly TierItemRow[])[],
  tierTotal: number
): number[] {
  const own = splitMonthly(groups, (i) => i.spendType);
  if (Math.abs(own.total - tierTotal) > 0.01 * Math.max(1, groups.length)) return own.parts;
  return splitMonthly(groups, (i) => i.spendType, tierTotal).parts;
}
