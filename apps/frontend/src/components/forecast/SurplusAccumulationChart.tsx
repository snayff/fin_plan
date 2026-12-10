import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { usePrefersReducedMotion } from "@/utils/motion";
import type { SurplusPoint } from "@finplan/shared";
import { useFormatCurrency } from "@/hooks/useFormatCurrency";
import { chartAxisTick, chartColours, chartTooltipStyle } from "@/config/chartColours";

interface SurplusAccumulationChartProps {
  data: SurplusPoint[];
}

export function SurplusAccumulationChart({ data }: SurplusAccumulationChartProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const formatCurrency = useFormatCurrency();
  const isEmpty = data.length < 2 || data.every((d) => d.cumulative === 0);
  const last = data[data.length - 1];

  return (
    <div className="border border-surface-elevated rounded-xl overflow-hidden">
      <div className="px-5 pt-4 pb-2">
        <span className="label-chart">Surplus Accumulation</span>
      </div>

      {isEmpty ? (
        <div className="h-40 flex items-center justify-center px-6">
          <p className="text-sm text-text-tertiary text-center">
            Complete your waterfall plan with a monthly surplus to see your accumulation projection
          </p>
        </div>
      ) : (
        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="surplusGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={chartColours.surplus} stopOpacity={0.2} />
                  <stop offset="95%" stopColor={chartColours.surplus} stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="year"
                tick={chartAxisTick}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tickFormatter={(v: number) => `£${Math.round(v / 1000)}k`}
                tick={chartAxisTick}
                tickLine={false}
                axisLine={false}
                width={48}
              />
              <Tooltip
                formatter={(value: number) => [formatCurrency(value), "Accumulated"]}
                contentStyle={chartTooltipStyle}
              />
              <Area
                type="monotone"
                dataKey="cumulative"
                stroke={chartColours.surplus}
                strokeWidth={2}
                fill="url(#surplusGrad)"
                dot={false}
                isAnimationActive={!prefersReducedMotion}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Stat row */}
      {!isEmpty && last && (
        <div className="px-5 py-3 border-t border-surface-elevated flex items-center gap-6">
          <div>
            <span className="text-xs text-text-tertiary">Today</span>
            <p className="font-numeric text-sm text-foreground tabular-nums">
              {formatCurrency(0)}
            </p>
          </div>
          <div>
            <span className="text-xs text-text-tertiary">Accumulated ({last.year})</span>
            <p className="font-numeric text-sm text-foreground tabular-nums">
              {formatCurrency(last.cumulative)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
