import type { WaterfallTier } from "@finplan/shared";
// Tier colours and labels for use in TierPage and child components
export type TierKey = WaterfallTier;

export interface TierConfig {
  tier: TierKey;
  label: string;
  /** Hex colour for the tier (for recharts / non-Tailwind contexts) */
  color: string;
  /** Tailwind text colour class for the tier */
  textClass: string;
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
// "/14" suffix) is never
// generated and silently renders nothing.

export const TIER_CONFIGS: Record<TierKey, TierConfig> = {
  income: {
    tier: "income",
    label: "Income",
    color: "#0ea5e9",
    textClass: "text-tier-income",
    borderClass: "border-tier-income",
    hoverBgClass: "hover:bg-tier-income/5",
    expandedBgClass: "bg-tier-income/8",
    selectedBgClass: "bg-tier-income/14",
    badgeClass: "bg-tier-income/10 border-tier-income/15",
  },
  committed: {
    tier: "committed",
    label: "Committed",
    color: "#6366f1",
    textClass: "text-tier-committed",
    borderClass: "border-tier-committed",
    hoverBgClass: "hover:bg-tier-committed/5",
    expandedBgClass: "bg-tier-committed/8",
    selectedBgClass: "bg-tier-committed/14",
    badgeClass: "bg-tier-committed/10 border-tier-committed/15",
  },
  discretionary: {
    tier: "discretionary",
    label: "Discretionary",
    color: "#a855f7",
    textClass: "text-tier-discretionary",
    borderClass: "border-tier-discretionary",
    hoverBgClass: "hover:bg-tier-discretionary/5",
    expandedBgClass: "bg-tier-discretionary/8",
    selectedBgClass: "bg-tier-discretionary/14",
    badgeClass: "bg-tier-discretionary/10 border-tier-discretionary/15",
  },
};
