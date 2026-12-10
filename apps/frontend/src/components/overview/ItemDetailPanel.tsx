import { lazy, Suspense, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ButtonPair } from "@/components/common/ButtonPair";
import { PanelState } from "@/components/common/PanelState";
import { Breadcrumb } from "@/components/common/Breadcrumb";
import { GlossaryTermMarker } from "@/components/help/GlossaryTermMarker";
import { buildChartData } from "@/components/tier/buildValueChartData";
import { formatItemAmount } from "@/components/tier/formatAmount";
import { useConfirmWaterfallItem, useTierItems, type TierItemRow } from "@/hooks/useWaterfall";
import { useSettings, getStalenessMonths } from "@/hooks/useSettings";
import { useShowPence } from "@/hooks/useFormatCurrency";
import { isStale, stalenessLabel } from "@/utils/dates";
import { TIERS } from "@/config/tiers";
import type { OverviewItemRef } from "@/pages/OverviewPage.resolver";

// The only recharts user on the Overview page: load the chart library when an
// item panel opens, not with the page. The placeholder keeps the chart's height.
const HistoryChart = lazy(() =>
  import("./HistoryChart").then((m) => ({ default: m.HistoryChart }))
);

/** The staleness threshold key for each item tier. */
const STALENESS_KEY = {
  income: "income_source",
  committed: "committed_item",
  discretionary: "discretionary_item",
} as const;

interface ItemDetailPanelProps {
  item: OverviewItemRef;
  onBack: () => void;
}

/**
 * The Overview's read view of one waterfall item: its amount, review state and
 * amount history. The item is read from its tier's item list, the same data
 * the tier page shows, and the history is built from its amount periods.
 * Confirming uses the tier page's hook; editing happens on the tier page.
 */
export function ItemDetailPanel({ item, onBack }: ItemDetailPanelProps) {
  const query = useTierItems(item.tier);
  const tier = TIERS[item.tier];

  return (
    <div className="flex flex-col h-full">
      <Breadcrumb parent={tier.label} current={item.name} onBack={onBack} />
      <div className="flex-1 overflow-y-auto min-h-0">
        <PanelState
          query={query}
          variant="detail"
          errorMessage="Couldn't load this item."
          isEmpty={(rows) => !rows.some((r) => r.id === item.id)}
          empty={
            <p className="p-4 text-sm text-muted-foreground">
              This item no longer exists. It may have been deleted.
            </p>
          }
        >
          {(rows) => <ItemDetail item={item} row={rows.find((r) => r.id === item.id)!} />}
        </PanelState>
      </div>
    </div>
  );
}

function ItemDetail({ item, row }: { item: OverviewItemRef; row: TierItemRow }) {
  const navigate = useNavigate();
  const { data: settings } = useSettings();
  const showPence = useShowPence();
  const confirm = useConfirmWaterfallItem(item.tier, row.id);
  const history = useMemo(() => buildChartData(row.periods ?? [], new Date()), [row.periods]);

  const thresholdMonths = getStalenessMonths(settings, STALENESS_KEY[item.tier]);
  const itemIsStale = isStale(row.lastReviewedAt, thresholdMonths);
  const amount = formatItemAmount(row.amount, row.spendType, showPence);
  const tier = TIERS[item.tier];

  function handleConfirm() {
    confirm.mutate(undefined, {
      onSuccess: () => toast.success("Still correct — marked as reviewed"),
    });
  }

  function handleEdit() {
    const params = new URLSearchParams({ subcategory: row.subcategoryId, focus: row.id });
    navigate(`${tier.route}?${params.toString()}`);
  }

  return (
    <div className="p-4 space-y-6">
      <div>
        <h2 className="text-lg font-semibold">{row.name}</h2>
        {item.tier === "income" && (
          <p className="text-xs text-muted-foreground mt-0.5">
            <GlossaryTermMarker entryId="net-income">Net Income</GlossaryTermMarker>
          </p>
        )}
        <p className={cn("text-hero font-numeric font-extrabold", tier.textClass)}>
          {amount.primary}
        </p>
        {amount.secondary && (
          <p className="text-sm text-muted-foreground mt-0.5">
            {row.spendType === "yearly" ? (
              <GlossaryTermMarker entryId="amortised">Amortised (÷12)</GlossaryTermMarker>
            ) : (
              "Monthly equivalent"
            )}{" "}
            {amount.secondary}
          </p>
        )}
        <p className={cn("text-sm mt-0.5", itemIsStale && "text-attention")}>
          {stalenessLabel(row.lastReviewedAt)}
        </p>
      </div>

      <section aria-labelledby="item-history-heading">
        <h3 id="item-history-heading" className="label-chart mb-1.5">
          Amount history
        </h3>
        <Suspense fallback={<div className="h-48" aria-hidden="true" />}>
          <HistoryChart data={history} />
        </Suspense>
      </section>

      <ButtonPair
        leftLabel={`Edit in ${tier.label}`}
        rightLabel="Still correct ✓"
        onLeftClick={handleEdit}
        onRightClick={handleConfirm}
        isLoading={confirm.isPending}
      />
    </div>
  );
}
