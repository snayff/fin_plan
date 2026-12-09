import { TwoPanelLayout } from "@/components/layout/TwoPanelLayout";
import { PageHeader } from "@/components/common/PageHeader";
import { PanelState } from "@/components/common/PanelState";
import { RightPanelHeader } from "@/components/common/RightPanelHeader";
import { useWaterfallSummary } from "@/hooks/useWaterfall";
import { useSettings } from "@/hooks/useSettings";
import { committedTotal, computeSurplus, toGBP, SETTINGS_DEFAULTS } from "@finplan/shared";
import type { WaterfallSummary } from "@finplan/shared";
import { GlossaryTermMarker } from "@/components/help/GlossaryTermMarker";
import { useFormatCurrency } from "@/hooks/useFormatCurrency";

/** Income, then each deduction, then what is left: the surplus. */
function surplusOf(data: WaterfallSummary) {
  const income = data.income.total;
  const committed = committedTotal(data.committed);
  const discretionary = data.discretionary.total;
  const { amount, percentOfIncome } =
    data.surplus ?? computeSurplus({ income, committed, discretionary });
  return { income, committed, discretionary, surplus: amount, surplusPct: percentOfIncome };
}

interface CascadeStepProps {
  label: string;
  /** Text colour of the tier this step belongs to. */
  tierClass: string;
  description: string;
  /** The tier's amount, signed for display ("− £800"); omitted on the last step. */
  amount?: string;
  resultLabel: string;
  result: string;
  isTerminus?: boolean;
}

/** One step of the cascade: a tier's amount and the running balance after it. */
function CascadeStep({
  label,
  tierClass,
  description,
  amount,
  resultLabel,
  result,
  isTerminus = false,
}: CascadeStepProps) {
  return (
    <div className="flex flex-col gap-1 py-3">
      <div className="flex justify-between items-baseline">
        <span className={`text-2xs font-bold uppercase tracking-wider ${tierClass}`}>
          {label}
        </span>
        {amount !== undefined && (
          <span className={`font-numeric text-2xs font-medium ${tierClass}`}>{amount}</span>
        )}
      </div>
      <div className="text-2xs text-foreground/50">{description}</div>
      <div className="flex justify-between items-baseline mt-0.5">
        <span className="label-chart">{resultLabel}</span>
        <span
          className={
            isTerminus
              ? "font-numeric text-base font-semibold text-tier-surplus"
              : "font-numeric text-ui font-semibold text-body-secondary"
          }
        >
          {result}
        </span>
      </div>
    </div>
  );
}

/**
 * Surplus is a result, not a list, so it has no subcategories or items. It
 * uses the same panel anatomy as the other tier pages: PageHeader and a
 * scroll region on the left, a right-panel header, and PanelState for
 * loading and errors.
 */
export default function SurplusPage() {
  const summaryQuery = useWaterfallSummary();
  const { data: settings } = useSettings();
  const benchmarkPct = settings?.surplusBenchmarkPct ?? SETTINGS_DEFAULTS.surplusBenchmarkPct;
  const formatCurrency = useFormatCurrency();
  const money = (n: number) => formatCurrency(toGBP(n));

  const totals = summaryQuery.data ? surplusOf(summaryQuery.data) : null;

  return (
    <div data-page="surplus" data-testid="surplus-page" className="h-full">
      <TwoPanelLayout
        label="Surplus"
        left={
          <div className="flex flex-col h-full">
            <PageHeader
              title="Surplus"
              colorClass="text-tier-surplus"
              total={totals ? totals.surplus : null}
              totalColorClass="text-tier-surplus"
            />
            <div className="flex-1 min-h-0 overflow-y-auto">
              <PanelState
                query={summaryQuery}
                variant="left"
                errorMessage="Couldn't load your surplus."
              >
                {(data) => {
                  const { income, committed, discretionary, surplus, surplusPct } = surplusOf(data);
                  return (
                    <div className="flex flex-col gap-6 px-4 pb-4">
                      <div className="flex flex-col divide-y divide-foreground/[0.07]">
                        <CascadeStep
                          label="Income"
                          tierClass="text-tier-income"
                          description="Total monthly income across all members"
                          amount={money(income)}
                          resultLabel="Balance"
                          result={money(income)}
                        />
                        <CascadeStep
                          label="Committed"
                          tierClass="text-tier-committed"
                          description="Fixed obligations deducted from income"
                          amount={`− ${money(committed)}`}
                          resultLabel="Remaining"
                          result={money(income - committed)}
                        />
                        <CascadeStep
                          label="Discretionary"
                          tierClass="text-tier-discretionary"
                          description="Planned variable spend deducted"
                          amount={`− ${money(discretionary)}`}
                          resultLabel="Remaining"
                          result={money(surplus)}
                        />
                        <CascadeStep
                          label="Surplus"
                          tierClass="text-tier-surplus"
                          description="What remains at the end of each month"
                          resultLabel="Monthly"
                          result={money(surplus)}
                          isTerminus
                        />
                      </div>
                      {income > 0 && surplusPct < benchmarkPct && (
                        <div
                          data-testid="surplus-benchmark-warning"
                          className="flex items-start gap-2 rounded-lg border border-attention/20 bg-attention/5 p-3 text-xs text-attention"
                        >
                          <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-attention" />
                          <span>
                            Your surplus is below your {benchmarkPct}%{" "}
                            <GlossaryTermMarker entryId="surplus-benchmark">
                              benchmark
                            </GlossaryTermMarker>
                            . A monthly surplus of around {benchmarkPct}% of income is a common
                            planning benchmark.
                          </span>
                        </div>
                      )}
                    </div>
                  );
                }}
              </PanelState>
            </div>
          </div>
        }
        right={
          <div className="flex h-full min-h-0 flex-col">
            <RightPanelHeader title="Monthly surplus" />
            <div className="flex-1 min-h-0 overflow-y-auto">
              <PanelState
                query={summaryQuery}
                variant="right"
                errorMessage="Couldn't load your surplus."
              >
                {(data) => {
                  const { surplus, surplusPct } = surplusOf(data);
                  return (
                    <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
                      <p className="text-sm text-foreground/50">
                        At the end of each month, you should have
                      </p>
                      <p className="font-numeric text-4xl font-bold text-tier-surplus">
                        {money(surplus)}
                      </p>
                      <p className="text-sm text-foreground/50">left over.</p>
                      <p className="mt-1 text-xs text-text-tertiary">
                        {surplusPct.toFixed(1)}%{" "}
                        <GlossaryTermMarker entryId="surplus-percentage">
                          surplus rate
                        </GlossaryTermMarker>
                      </p>
                    </div>
                  );
                }}
              </PanelState>
            </div>
          </div>
        }
      />
    </div>
  );
}
