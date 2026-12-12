import { motion, LayoutGroup } from "framer-motion";
import { usePrefersReducedMotion } from "@/utils/motion";
import { AnimatedCurrency } from "@/components/common/AnimatedCurrency";
import { SkeletonLoader } from "@/components/common/SkeletonLoader";
import { isStale } from "@/utils/dates";
import type { TierConfig, TierKey } from "@/config/tiers";
import type { TierItemRow } from "@/hooks/useWaterfall";
import { LeftNavButton } from "@/components/common/LeftNavButton";

interface SubcategoryRow {
  id: string;
  name: string;
  tier: TierKey;
  sortOrder: number;
  isLocked: boolean;
}

interface SubcategorySummary {
  subcategoryId: string;
  name: string;
  total: number;
  items: TierItemRow[];
}

interface Props {
  tier: TierKey;
  config: TierConfig;
  subcategories: SubcategoryRow[];
  subcategoryTotals: Record<string, SubcategorySummary>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  isLoading: boolean;
  now?: Date;
  stalenessMonths?: number;
}

const containerVariants = {
  initial: {},
  animate: { transition: { staggerChildren: 0.06 } },
};

const rowVariants = {
  initial: { opacity: 0, x: -22 },
  animate: { opacity: 1, x: 0, transition: { duration: 0.2, ease: [0.25, 1, 0.5, 1] } },
};

export default function SubcategoryList({
  tier,
  config,
  subcategories,
  subcategoryTotals,
  selectedId,
  onSelect,
  isLoading,
  now = new Date(),
  stalenessMonths = 12,
}: Props) {
  const reduced = usePrefersReducedMotion();

  if (isLoading) {
    return <SkeletonLoader variant="left-panel" />;
  }

  return (
    <LayoutGroup>
      <motion.nav
        aria-label="Subcategories"
        variants={containerVariants}
        initial={reduced ? false : "initial"}
        animate="animate"
      >
        {subcategories.map((sub) => {
          const isSelected = sub.id === selectedId;
          const summary = subcategoryTotals[sub.id];
          const isSubStale = (subcategoryTotals[sub.id]?.items ?? []).some((item) =>
            isStale(item.lastReviewedAt, stalenessMonths, now)
          );
          return (
            <LeftNavButton
              key={sub.id}
              data-testid={`subcategory-row-${sub.id}`}
              selected={isSelected}
              onClick={() => onSelect(sub.id)}
              variants={rowVariants}
              accent={config}
              indicatorLayoutId={`subcategory-indicator-${tier}`}
              trailing={<AnimatedCurrency value={summary?.total ?? 0} />}
            >
              <span className="w-2 shrink-0 flex items-center justify-center">
                {isSubStale && (
                  <span
                    data-testid={`stale-dot-${sub.id}`}
                    className="h-1.5 w-1.5 rounded-full bg-attention"
                    aria-hidden
                  />
                )}
              </span>
              <span className="flex-1">{sub.name}</span>
            </LeftNavButton>
          );
        })}
      </motion.nav>
    </LayoutGroup>
  );
}
