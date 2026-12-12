import { INCOME_TYPE_LABELS, IncomeTypeEnum } from "@finplan/shared";
import type { IncomeType, WaterfallSummary, WaterfallTier } from "@finplan/shared";

/**
 * Composite URL param schema for the Overview right panel:
 *   ?view=item:<id>         → item detail (id resolved against summary)
 *   ?view=type:<incomeType> → income type panel (e.g. type:salary)
 *   ?view=committed-bills   → committed bills panel
 *   (absent)                → no detail; left-only on mobile, summary on desktop
 *
 * URL is the single source of truth — supports refresh, deep-link, and OS
 * back to clear selection. See docs/4. planning/mobile-accessibility/plan.md
 * § Decision 5 + Item 1 amendment.
 */

export const INCOME_TYPES: readonly IncomeType[] = IncomeTypeEnum.options;

/** An item the right panel shows: enough to find it in its tier's item list. */
export interface OverviewItemRef {
  id: string;
  tier: WaterfallTier;
  name: string;
}

export type ResolvedView =
  | { type: "none" }
  | { type: "item"; item: OverviewItemRef }
  | { type: "income_type"; incomeType: IncomeType; label: string }
  | { type: "committed_bills" };

/**
 * Resolve `?view=...` URL value into the right-panel discriminated union.
 * Returns `{ type: "none" }` when value is null/unresolvable so the page renders
 * the default summary panel. Re-derives item snapshots from `summary` so edits
 * to the underlying record are reflected (fixes the latent staleness bug
 * called out in the plan).
 */
export function resolveOverviewView(
  raw: string | null,
  summary: WaterfallSummary | undefined
): ResolvedView {
  if (raw == null) return { type: "none" };

  if (raw === "committed-bills") return { type: "committed_bills" };

  if (raw.startsWith("type:")) {
    const t = raw.slice("type:".length) as IncomeType;
    if (INCOME_TYPES.includes(t)) {
      return { type: "income_type", incomeType: t, label: INCOME_TYPE_LABELS[t] };
    }
    return { type: "none" };
  }

  if (raw.startsWith("item:") && summary) {
    const item = findItem(summary, raw.slice("item:".length));
    return item ? { type: "item", item } : { type: "none" };
  }

  return { type: "none" };
}

/** Finds an item of any tier in the summary by id. */
function findItem(summary: WaterfallSummary, id: string): OverviewItemRef | null {
  const candidates: [WaterfallTier, { id: string; name: string }[]][] = [
    ["income", summary.income.byType.flatMap((g) => g.sources)],
    ["committed", [...summary.committed.bills, ...summary.committed.nonMonthlyBills]],
    [
      "discretionary",
      [...summary.discretionary.categories, ...summary.discretionary.savings.allocations],
    ],
  ];
  for (const [tier, items] of candidates) {
    const found = items.find((i) => i.id === id);
    if (found) return { id: found.id, tier, name: found.name };
  }
  return null;
}

export function encodeViewParam(view: ResolvedView): string | null {
  switch (view.type) {
    case "none":
      return null;
    case "item":
      return `item:${view.item.id}`;
    case "income_type":
      return `type:${view.incomeType}`;
    case "committed_bills":
      return "committed-bills";
  }
}
