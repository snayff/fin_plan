import { useState } from "react";
import type { ForecastHorizon } from "@finplan/shared";
import { TimeHorizonSelector } from "@/components/forecast/TimeHorizonSelector";
import { NetWorthChart } from "@/components/forecast/NetWorthChart";
import { SurplusAccumulationChart } from "@/components/forecast/SurplusAccumulationChart";
import { AccountAccumulationChart } from "@/components/forecast/AccountAccumulationChart";
import { RetirementSummary } from "@/components/forecast/RetirementSummary";
import { GlossaryTermMarker } from "@/components/help/GlossaryTermMarker";
import { PanelError } from "@/components/common/PanelError";
import { useForecast } from "@/hooks/useForecast";
import { chartColours } from "@/config/chartColours";

const CHART_SKELETON = (
  <div className="bg-card border border-border rounded-xl h-48 animate-pulse" />
);

export function GrowthSectionPanel() {
  const [horizon, setHorizon] = useState<ForecastHorizon>(10);
  const { data, isLoading, isError, refetch } = useForecast(horizon);

  const currentYear = new Date().getFullYear();
  const horizonEndYear = currentYear + horizon;

  const retirementMarkers = (data?.retirement ?? [])
    .filter((m) => m.retirementYear != null && m.retirementYear >= currentYear)
    .map((m) => ({
      year: Math.min(m.retirementYear!, horizonEndYear),
      name: m.memberName,
      beyondHorizon: m.retirementYear! > horizonEndYear,
    }));

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-3 border-b border-foreground/5">
        <h2 className="font-heading text-base font-bold text-foreground">Growth</h2>
        <TimeHorizonSelector value={horizon} onChange={setHorizon} />
      </div>
      {isError ? (
        <PanelError
          variant="right"
          onRetry={() => void refetch()}
          message="Couldn't load your forecast."
        />
      ) : (
        <div className="flex flex-col gap-4 p-4">
          {isLoading ? (
            CHART_SKELETON
          ) : (
            <NetWorthChart
              data={data?.netWorth ?? []}
              retirementMarkers={retirementMarkers}
              monthlyContributions={data?.monthlyContributionsByScope?.netWorth}
            />
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {isLoading ? (
              <>
                {CHART_SKELETON}
                {CHART_SKELETON}
                {CHART_SKELETON}
              </>
            ) : (
              <>
                <SurplusAccumulationChart data={data?.surplus ?? []} />
                <AccountAccumulationChart
                  label="Savings Accumulation"
                  data={data?.savings ?? []}
                  monthlyContributions={data?.monthlyContributionsByScope?.savings}
                  accent={{ stroke: chartColours.savings, gradId: "savingsGrad" }}
                  emptyMessage={
                    <>
                      Add a savings account to see your{" "}
                      <GlossaryTermMarker entryId="projection">projection</GlossaryTermMarker>
                    </>
                  }
                />
                <AccountAccumulationChart
                  label="Stocks & Shares Accumulation"
                  data={data?.stocksAndShares ?? []}
                  monthlyContributions={data?.monthlyContributionsByScope?.stocksAndShares}
                  accent={{ stroke: chartColours.stocksAndShares, gradId: "ssGrad" }}
                  emptyMessage="Add a stocks & shares account to see your projection"
                />
              </>
            )}
          </div>

          {isLoading ? (
            CHART_SKELETON
          ) : (
            <RetirementSummary members={data?.retirement ?? []} horizonEndYear={horizonEndYear} />
          )}
        </div>
      )}
    </div>
  );
}
