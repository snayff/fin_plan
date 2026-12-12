import type { CSSProperties } from "react";
import { TIERS, type TierKey } from "./tiers";

/**
 * Colours for charts, sparklines and other SVG that takes a colour value
 * rather than a class. Every value here is a reference to a design token in
 * src/index.css, so a token change reaches the charts too. Chart components
 * take their colours from this module, never from literals.
 *
 * The values are CSS colour strings (`hsl(var(--chart-6))`). They work in SVG
 * attributes (`fill`, `stroke`, `stopColor`), inline styles and Recharts
 * props, because the browser resolves them when it paints.
 */

/** Colour tokens a chart may read. */
export type ColourToken =
  | "background"
  | "foreground"
  | "primary"
  | "page-accent"
  | "attention"
  | "surface-elevated"
  | "surface-elevated-border"
  | "surface-overlay"
  | "surface-overlay-border"
  | `tier-${TierKey | "surplus"}`
  | `chart-${1 | 2 | 3 | 4 | 5 | 6 | 7}`;

/**
 * A token as a CSS colour, optionally at an absolute alpha. Foreground with no
 * alpha uses its design default (0.92), as `text-foreground` does.
 */
export function tokenColour(token: ColourToken, alpha?: number): string {
  if (alpha !== undefined) return `hsl(var(--${token}) / ${alpha})`;
  if (token === "foreground") return "hsl(var(--foreground) / var(--foreground-alpha))";
  return `hsl(var(--${token}))`;
}

export const chartColours = {
  /** Value and label text drawn inside a chart (doughnut centre). */
  text: tokenColour("foreground"),
  /** Axis tick labels and secondary chart text. */
  axis: tokenColour("foreground", 0.4),
  /** Hover cursor line. */
  cursor: tokenColour("foreground", 0.15),
  /** Empty track behind a doughnut with no data. */
  track: tokenColour("foreground", 0.1),
  /** Dot outline drawn against the page. */
  background: tokenColour("background"),
  attention: tokenColour("attention"),
  primary: tokenColour("primary"),
  accent: tokenColour("page-accent"),

  /** Series. Tier data uses its tier colour (`TIERS[tier].color`). */
  netWorth: tokenColour("chart-6"),
  netWorthReal: tokenColour("chart-2"),
  netWorthSparkline: tokenColour("chart-7"),
  pension: tokenColour("chart-6"),
  savings: tokenColour("chart-2"),
  stocksAndShares: tokenColour("chart-1"),
  retirementMarker: tokenColour("chart-6"),
  surplus: TIERS.surplus.color,
} as const;

/** Recharts `<Tooltip contentStyle>` shared by every chart. */
export const chartTooltipStyle: CSSProperties = {
  background: tokenColour("surface-elevated"),
  border: `1px solid ${tokenColour("surface-elevated-border")}`,
  borderRadius: 8,
  fontSize: 12,
};

/** Recharts axis `tick` props shared by every chart. */
export const chartAxisTick = { fontSize: 11, fill: chartColours.axis } as const;

/**
 * Shades of one tier's colour for the segments of a breakdown chart, brightest
 * first (index 0 goes to the largest segment). The ramp runs from the tier
 * colour lightened towards the text colour, through the tier colour itself,
 * down towards the page background, so every segment still reads as that
 * tier. At most seven shades; `count` is clamped to 0–7 and spread evenly
 * across the ramp.
 */
const SHADE_RAMP = [
  { toward: "foreground", tier: 70 },
  { toward: null, tier: 100 },
  { toward: "background", tier: 82 },
  { toward: "background", tier: 66 },
  { toward: "background", tier: 52 },
  { toward: "background", tier: 40 },
  { toward: "background", tier: 30 },
] as const;

function shade(tier: TierKey, step: (typeof SHADE_RAMP)[number]): string {
  const base = TIERS[tier].color;
  if (step.toward === null) return base;
  return `color-mix(in srgb, ${base} ${step.tier}%, hsl(var(--${step.toward})))`;
}

export function tierShades(tier: TierKey, count: number): string[] {
  const n = Math.min(Math.max(count, 0), SHADE_RAMP.length);
  if (n === 0) return [];
  if (n === 1) return [shade(tier, SHADE_RAMP[1]!)];
  return Array.from({ length: n }, (_, i) => {
    const idx = Math.round((i / (n - 1)) * (SHADE_RAMP.length - 1));
    return shade(tier, SHADE_RAMP[idx]!);
  });
}
