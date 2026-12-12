import { LineChart, Line, XAxis, YAxis, ResponsiveContainer, Tooltip } from "recharts";
import { format } from "date-fns";
import { usePrefersReducedMotion } from "@/utils/motion";
import { useFormatCurrency } from "@/hooks/useFormatCurrency";
import { chartAxisTick, chartColours, chartTooltipStyle } from "@/config/chartColours";

interface HistoryChartProps {
  /** Dated amounts, `date` as YYYY-MM-DD; each holds until the next point. */
  data: { date: string; value: number }[];
}

const monthLabel = (time: number) => format(new Date(time), "MMM yy");

/** An item's amount over time, drawn as steps: an amount holds until it changes. */
export function HistoryChart({ data }: HistoryChartProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const formatCurrency = useFormatCurrency();

  if (data.length < 2) {
    return (
      <div className="h-48 flex items-center justify-center">
        <span className="text-sm text-muted-foreground">No changes yet</span>
      </div>
    );
  }

  const chartData = data.map((d) => ({ time: new Date(d.date).getTime(), value: d.value }));

  return (
    <div className="h-48">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
          <XAxis
            dataKey="time"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tickFormatter={monthLabel}
            tick={chartAxisTick}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            tickFormatter={(v: number) => formatCurrency(v)}
            tick={chartAxisTick}
            tickLine={false}
            axisLine={false}
            width={72}
          />
          <Tooltip
            contentStyle={chartTooltipStyle}
            formatter={(value: number) => [formatCurrency(value), "Amount"]}
            labelFormatter={(time: number) => format(new Date(time), "d MMM yyyy")}
          />
          <Line
            type="stepAfter"
            dataKey="value"
            stroke={chartColours.primary}
            strokeWidth={2}
            dot={false}
            isAnimationActive={!prefersReducedMotion}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
