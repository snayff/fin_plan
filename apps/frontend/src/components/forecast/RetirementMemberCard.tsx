import { NavLink } from "react-router-dom";
import type { RetirementMemberProjection } from "@finplan/shared";
import { useFormatCurrency } from "@/hooks/useFormatCurrency";
import { chartColours } from "@/config/chartColours";

interface RetirementMemberCardProps {
  member: RetirementMemberProjection;
  horizonEndYear: number;
}

const BREAKDOWN_COLOURS = {
  pension: chartColours.pension,
  savings: chartColours.savings,
  stocksAndShares: chartColours.stocksAndShares,
} as const;

export function RetirementMemberCard({ member, horizonEndYear }: RetirementMemberCardProps) {
  const formatCurrency = useFormatCurrency();

  const last = member.series[member.series.length - 1];
  const statPoint =
    member.retirementYear != null
      ? (member.series.find((s) => s.year === member.retirementYear) ?? last)
      : last;

  const retirementLabel =
    member.retirementYear != null && member.retirementYear <= horizonEndYear
      ? `At retirement (${member.retirementYear})`
      : `At ${horizonEndYear}`;

  const total = statPoint ? statPoint.pension + statPoint.savings + statPoint.stocksAndShares : 0;

  return (
    <div className="border border-surface-elevated rounded-xl p-5 flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-heading text-sm font-semibold text-foreground">
          {member.memberName}
        </h3>
        {member.retirementYear != null && (
          <span className="text-xs text-text-tertiary">{retirementLabel}</span>
        )}
      </div>

      {member.retirementYear == null ? (
        <p className="text-sm text-text-tertiary">
          Set {member.memberName}&apos;s retirement year in{" "}
          <NavLink to="/settings" className="underline text-page-accent">
            Settings
          </NavLink>{" "}
          to see their projection
        </p>
      ) : (
        <>
          <p className="font-numeric text-2xl font-semibold text-foreground tabular-nums">
            {formatCurrency(total)}
          </p>
          <div className="flex items-center gap-4 flex-wrap">
            {(
              [
                { key: "pension", label: "Pension" },
                { key: "savings", label: "Savings" },
                { key: "stocksAndShares", label: "S&S" },
              ] as const
            ).map(({ key, label }) => (
              <div key={key} className="flex items-center gap-1.5">
                <div
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: BREAKDOWN_COLOURS[key] }}
                />
                <span className="text-xs text-text-tertiary">{label}</span>
                {statPoint && (
                  <span className="font-numeric text-xs text-text-secondary tabular-nums">
                    {formatCurrency(statPoint[key])}
                  </span>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
