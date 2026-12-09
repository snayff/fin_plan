import type { WaterfallTier } from "@finplan/shared";

/**
 * The waterfall tiers: the single source of their keys, order, labels, routes
 * and colour tokens. Components read tier names and colours from here rather
 * than keeping their own maps.
 *
 * `TierKey` is a tier that holds items (income, committed, discretionary), as
 * the API defines it. Surplus is the result of the cascade, not a list of
 * items, so it is a tier only for display: `CascadeTierKey` includes it.
 */
export type TierKey = WaterfallTier;
export type CascadeTierKey = TierKey | "surplus";

/**
 * Every tier in waterfall order, ending with surplus. `TIERS` below is typed
 * by key, so a tier added to the API fails to compile until it is configured.
 */
export const TIER_ORDER = [
  "income",
  "committed",
  "discretionary",
  "surplus",
] as const satisfies readonly CascadeTierKey[];

/** Tiers that hold items, in waterfall order. */
export const ITEM_TIERS: readonly TierKey[] = TIER_ORDER.filter(
  (tier): tier is TierKey => tier !== "surplus"
);

/** A tier's config. `K` defaults to the item tiers, which most components show. */
export interface TierConfig<K extends CascadeTierKey = TierKey> {
  tier: K;
  label: string;
  route: string;
  /** The tier's colour token in src/index.css (`--tier-income`, …). */
  token: `tier-${K}`;
  /** CSS colour for SVG, charts and inline styles: `hsl(var(--tier-income))`. */
  color: string;
  /** Tailwind text colour class for the tier */
  textClass: string;
  /** Solid tier-coloured background (dots, bars) */
  dotClass: string;
  /** Tailwind border colour class (for selected left border) */
  borderClass: string;
  /** Tailwind hover bg class at 5% opacity (for unselected subcategory rows) */
  hoverBgClass: string;
  /** Tint behind an expanded item row (8% opacity) */
  expandedBgClass: string;
  /** Tint behind the selected subcategory nav row (14% opacity) */
  selectedBgClass: string;
  /** Background + border for small tier-coloured badges (10% / 15% opacity) */
  badgeClass: string;
}

// Every class below must be a complete literal string. Tailwind finds classes
// by scanning source text, so one assembled at runtime (a base class plus a
// "/14" suffix) is never generated and silently renders nothing.
export const TIERS: { [K in CascadeTierKey]: TierConfig<K> } = {
  income: {
    tier: "income",
    label: "Income",
    route: "/income",
    token: "tier-income",
    color: "hsl(var(--tier-income))",
    textClass: "text-tier-income",
    dotClass: "bg-tier-income",
    borderClass: "border-tier-income",
    hoverBgClass: "hover:bg-tier-income/5",
    expandedBgClass: "bg-tier-income/8",
    selectedBgClass: "bg-tier-income/14",
    badgeClass: "bg-tier-income/10 border-tier-income/15",
  },
  committed: {
    tier: "committed",
    label: "Committed",
    route: "/committed",
    token: "tier-committed",
    color: "hsl(var(--tier-committed))",
    textClass: "text-tier-committed",
    dotClass: "bg-tier-committed",
    borderClass: "border-tier-committed",
    hoverBgClass: "hover:bg-tier-committed/5",
    expandedBgClass: "bg-tier-committed/8",
    selectedBgClass: "bg-tier-committed/14",
    badgeClass: "bg-tier-committed/10 border-tier-committed/15",
  },
  discretionary: {
    tier: "discretionary",
    label: "Discretionary",
    route: "/discretionary",
    token: "tier-discretionary",
    color: "hsl(var(--tier-discretionary))",
    textClass: "text-tier-discretionary",
    dotClass: "bg-tier-discretionary",
    borderClass: "border-tier-discretionary",
    hoverBgClass: "hover:bg-tier-discretionary/5",
    expandedBgClass: "bg-tier-discretionary/8",
    selectedBgClass: "bg-tier-discretionary/14",
    badgeClass: "bg-tier-discretionary/10 border-tier-discretionary/15",
  },
  surplus: {
    tier: "surplus",
    label: "Surplus",
    route: "/surplus",
    token: "tier-surplus",
    color: "hsl(var(--tier-surplus))",
    textClass: "text-tier-surplus",
    dotClass: "bg-tier-surplus",
    borderClass: "border-tier-surplus",
    hoverBgClass: "hover:bg-tier-surplus/5",
    expandedBgClass: "bg-tier-surplus/8",
    selectedBgClass: "bg-tier-surplus/14",
    badgeClass: "bg-tier-surplus/10 border-tier-surplus/15",
  },
};
