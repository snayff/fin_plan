// Micro charts, allowance bars and list empties.
import type { IsaMemberPosition } from "@finplan/shared";
import { SummarySparkline } from "@/components/overview/SummarySparkline";
import { IsaMemberBar } from "@/components/assets/IsaMemberBar";
import { GhostedListEmpty } from "@/components/ui/GhostedListEmpty";
import { chartColours } from "@/config/chartColours";
import { TIERS } from "@/config/tiers";
import { DocPointer, PatternGroup, PatternSection } from "./PatternSection";
import { PatternExample } from "./PatternExample";

const noop = () => {};

/** Twelve month-start points ending this month, from `values`. */
function monthlySeries(values: number[]): { date: string; value: number }[] {
  const now = new Date();
  return values.map((value, i) => {
    const d = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (values.length - 1 - i), 1)
    );
    return { date: d.toISOString().slice(0, 10), value };
  });
}

const INCOME_SERIES = monthlySeries([
  4500, 4500, 4800, 4800, 4800, 5000, 5000, 5200, 5200, 5200, 5200, 5200,
]);
const NET_WORTH_SERIES = monthlySeries([
  41000, 42200, 41800, 43500, 44900, 44100, 46300, 47800, 48600, 48100, 50200, 51400,
]);

const ISA_LIMIT = 20_000;
const ISA_POSITIONS: IsaMemberPosition[] = [
  {
    memberId: "member-jane",
    name: "Jane Smith",
    used: 8400,
    forecast: 6000,
    forecastedYearTotal: 14_400,
    monthlyPlanned: 500,
    estimatedFlag: false,
  },
  {
    memberId: "member-alex",
    name: "Alex Smith",
    used: 15_000,
    forecast: 7000,
    forecastedYearTotal: 22_000,
    monthlyPlanned: 1000,
    estimatedFlag: true,
  },
];

export function DataDisplayRenewPatterns() {
  return (
    <PatternGroup title="Data display">
      <PatternSection id="history-sparkline" title="SummarySparkline" doc="§ 4.9 Micro Charts">
        <div className="grid grid-cols-2 gap-4">
          <PatternExample label="Tier colour (TIERS.income.color) — hover for values">
            <SummarySparkline data={INCOME_SERIES} color={TIERS.income.color} />
          </PatternExample>
          <PatternExample label="Chart colour (chartColours.netWorthSparkline)">
            <SummarySparkline data={NET_WORTH_SERIES} color={chartColours.netWorthSparkline} />
          </PatternExample>
        </div>
      </PatternSection>

      <PatternSection id="isa-allowance-bar" title="IsaMemberBar" doc="§ 3.4 Wealth & Planner">
        <PatternExample label="Within the limit, and forecast over it (estimated)">
          {ISA_POSITIONS.map((pos) => (
            <IsaMemberBar
              key={pos.memberId}
              pos={pos}
              annualLimit={ISA_LIMIT}
              showName
              showPence={false}
            />
          ))}
        </PatternExample>
      </PatternSection>

      <PatternSection id="empty-states" title="GhostedListEmpty" doc="§ 3.5 Empty States">
        <div className="grid grid-cols-2 gap-4">
          <PatternExample label="Fading skeleton + CTA card">
            <GhostedListEmpty
              ctaHeading="No income yet"
              ctaText="Add a source to start the waterfall."
              onCtaClick={noop}
            />
          </PatternExample>
          <PatternExample label="Informational (no CTA)">
            <GhostedListEmpty ctaText="Nothing due this month." showCta={false} />
          </PatternExample>
        </div>
        <DocPointer what="the Card pattern (no shared component)" doc="design-system.md § 3.7" />
      </PatternSection>
    </PatternGroup>
  );
}
