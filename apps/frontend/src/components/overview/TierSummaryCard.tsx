import type { SparklinePoint } from "@finplan/shared";
import { SummarySparkline } from "./SummarySparkline";
import { useFormatCurrency } from "@/hooks/useFormatCurrency";
import { TIERS, type CascadeTierKey } from "@/config/tiers";

interface TierSummaryCardProps {
  tier: CascadeTierKey;
  amount: number;
  sparklineData: SparklinePoint[];
}

export function TierSummaryCard({ tier, amount, sparklineData }: TierSummaryCardProps) {
  const formatCurrency = useFormatCurrency();
  const config = TIERS[tier];

  return (
    <div className="rounded-xl border border-border bg-card py-4">
      <p
        className={`mb-2 text-center font-heading text-ui font-semibold uppercase tracking-tier ${config.textClass}`}
      >
        {config.label.toUpperCase()}
      </p>
      <p
        className="mb-3 text-center font-numeric font-medium tabular-nums text-foreground"
        style={{ fontSize: "19px" }}
      >
        {formatCurrency(amount)}
      </p>
      <SummarySparkline
        data={sparklineData}
        color={config.color}
        currentValue={amount}
        paddingX={14}
      />
    </div>
  );
}
