import { useId, useMemo, useState, type PointerEvent } from "react";
import { format, isValid, parseISO } from "date-fns";
import { formatCurrency } from "@/utils/format";
import { useSettings } from "@/hooks/useSettings";
import {
  nearestIndex,
  sparklineAreaPath,
  sparklineLinePath,
  sparklinePoints,
} from "./sparklinePath";

interface SummarySparklineProps {
  data: Array<{ date: string; value: number }>;
  color: string;
  currentValue?: number;
  paddingX?: number;
}

// The SVG draws in a fixed 100 × 40 box stretched to the container's width
// (preserveAspectRatio="none"); strokes keep their width through
// vector-effect, and the hover dot is an HTML element so it stays round.
const VIEW_WIDTH = 100;
const HEIGHT = 40;

function SparklineTooltip({
  date,
  value,
  color,
  xFraction,
}: {
  date: string;
  value: number;
  color: string;
  xFraction: number;
}) {
  const { data: settings } = useSettings();
  const showPence = settings?.showPence ?? false;
  const parsed = parseISO(date);
  const dateLabel = isValid(parsed) ? format(parsed, "MMM yyyy") : null;
  // Sit beside the cursor, on whichever side has more room.
  const side =
    xFraction <= 0.5
      ? { left: `calc(${xFraction * 100}% + 8px)` }
      : { right: `calc(${(1 - xFraction) * 100}% + 8px)` };

  return (
    <div
      className="pointer-events-none absolute top-0 z-10 whitespace-nowrap bg-surface-overlay border border-[hsl(var(--surface-overlay-border))] rounded px-2 py-1 text-xs leading-snug"
      style={side}
    >
      {dateLabel && <div className="text-white/50">{dateLabel}</div>}
      <div style={{ color }}>{formatCurrency(value, showPence)}</div>
    </div>
  );
}

/**
 * A 40 px area sparkline with a hover read-out, drawn as plain SVG so the
 * overview and tier pages don't load the chart library for it.
 */
export function SummarySparkline({
  data,
  color,
  currentValue = 0,
  paddingX = 0,
}: SummarySparklineProps) {
  const id = useId();
  const gradientId = `sg-${id.replace(/:/g, "")}`;
  const [active, setActive] = useState<number | null>(null);

  const chartData = useMemo(
    () =>
      data.length >= 2
        ? data
        : [
            { date: "start", value: currentValue },
            { date: "end", value: currentValue },
          ],
    [data, currentValue]
  );

  const points = useMemo(
    () =>
      sparklinePoints(
        chartData.map((d) => d.value),
        VIEW_WIDTH,
        HEIGHT
      ),
    [chartData]
  );
  const line = useMemo(() => sparklineLinePath(points), [points]);
  const area = useMemo(() => sparklineAreaPath(points, HEIGHT), [points]);

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return;
    setActive(nearestIndex((e.clientX - rect.left) / rect.width, points.length));
  };

  const activePoint = active === null ? undefined : points[active];
  const activeDatum = active === null ? undefined : chartData[active];
  const xFraction = activePoint ? activePoint.x / VIEW_WIDTH : 0;

  return (
    <div style={{ marginLeft: paddingX, marginRight: paddingX }}>
      <div
        className="relative"
        style={{ height: HEIGHT }}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setActive(null)}
        data-testid="summary-sparkline"
      >
        <svg
          width="100%"
          height={HEIGHT}
          viewBox={`0 0 ${VIEW_WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
          className="block overflow-visible"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.2} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#${gradientId})`} stroke="none" />
          {activePoint && (
            <line
              x1={activePoint.x}
              x2={activePoint.x}
              y1={0}
              y2={HEIGHT}
              stroke={color}
              strokeWidth={1}
              strokeOpacity={0.4}
              vectorEffect="non-scaling-stroke"
            />
          )}
          <path
            d={line}
            fill="none"
            stroke={color}
            strokeWidth={1.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {activePoint && activeDatum && (
          <>
            <span
              className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{
                left: `${xFraction * 100}%`,
                top: activePoint.y,
                backgroundColor: color,
              }}
            />
            <SparklineTooltip
              date={activeDatum.date}
              value={activeDatum.value}
              color={color}
              xFraction={xFraction}
            />
          </>
        )}
      </div>
    </div>
  );
}
