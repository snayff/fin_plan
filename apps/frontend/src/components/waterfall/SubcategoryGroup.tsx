import type { WaterfallTier } from "@finplan/shared";
import { splitMonthly } from "@finplan/shared";
import { formatCurrency } from "@/utils/format";
import { TierRow } from "./TierRow";
import { columnCount } from "./tierRowFormat";
import type { TierItemRow } from "@/hooks/useWaterfall";

interface Subcategory {
  id: string;
  name: string;
  sortOrder: number;
}

interface Member {
  id: string;
  firstName: string;
  name: string;
}

type TierItemRowWithExtra = TierItemRow & { isDraft?: boolean };

interface Props {
  tier: WaterfallTier;
  subcategory: Subcategory;
  items: TierItemRowWithExtra[];
  members: Member[];
  showPence: boolean;
  /**
   * This group's share of the tier total, allocated by the tier table so the
   * group totals add up to the tier total exactly. Omitted, the group rounds
   * its own total.
   */
  total?: number;
  onAddDraft: (subcategoryId: string) => void;
  onDeleteItem: (id: string) => Promise<unknown>;
  onSaveName: (id: string, name: string) => Promise<unknown>;
  onSaveAmount: (id: string, amount: number) => Promise<unknown>;
}

export function SubcategoryGroup({
  tier,
  subcategory,
  items,
  members,
  showPence,
  total: allocatedTotal,
  onAddDraft,
  onDeleteItem,
  onSaveName,
  onSaveAmount,
}: Props) {
  // The rows' monthly amounts add up exactly to the group total.
  const { total, parts } = splitMonthly(
    items.map((i) => [i]),
    (i) => i.spendType,
    allocatedTotal
  );
  const colSpan = columnCount(tier);

  return (
    <>
      <tr className="bg-foreground/[0.02]">
        <td colSpan={colSpan} className="label-chart px-3 py-2" aria-label={subcategory.name}>
          <div className="flex items-baseline justify-between">
            <span>{subcategory.name}</span>
            <span className="font-numeric text-xs tabular-nums text-text-secondary">
              {formatCurrency(total, showPence)}/mo
            </span>
          </div>
        </td>
      </tr>
      {items.map((item, i) => (
        <TierRow
          key={item.id}
          tier={tier}
          item={item}
          members={members}
          showPence={showPence}
          monthlyAmount={parts[i]}
          onSaveName={(name) => onSaveName(item.id, name)}
          onSaveAmount={(amount) => onSaveAmount(item.id, amount)}
          onDelete={() => onDeleteItem(item.id)}
        />
      ))}
      <tr>
        <td colSpan={colSpan} className="px-3 py-1.5 text-left">
          <button
            type="button"
            aria-label={`Add item to ${subcategory.name}`}
            onClick={() => onAddDraft(subcategory.id)}
            className="text-xs italic text-text-tertiary transition-colors hover:text-text-secondary"
          >
            + add
          </button>
        </td>
      </tr>
    </>
  );
}
