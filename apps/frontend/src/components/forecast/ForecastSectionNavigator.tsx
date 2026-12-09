import { motion, LayoutGroup } from "framer-motion";
import { usePrefersReducedMotion } from "@/utils/motion";
import { LeftNavButton } from "@/components/common/LeftNavButton";

export type ForecastSection = "cashflow" | "growth";

interface ForecastSectionNavigatorProps {
  selected: ForecastSection;
  onSelect: (section: ForecastSection) => void;
}

const ENTRIES: Array<{ id: ForecastSection; label: string }> = [
  { id: "cashflow", label: "Cashflow" },
  { id: "growth", label: "Growth" },
];

const containerVariants = {
  initial: {},
  animate: { transition: { staggerChildren: 0.06 } },
};

const rowVariants = {
  initial: { opacity: 0, x: -22 },
  animate: { opacity: 1, x: 0, transition: { duration: 0.2, ease: [0.25, 1, 0.5, 1] } },
};

export function ForecastSectionNavigator({ selected, onSelect }: ForecastSectionNavigatorProps) {
  const reduced = usePrefersReducedMotion();

  return (
    <LayoutGroup>
      <motion.nav
        aria-label="Forecast sections"
        className="flex flex-col"
        variants={containerVariants}
        initial={reduced ? false : "initial"}
        animate="animate"
      >
        {ENTRIES.map((e) => {
          const active = e.id === selected;
          return (
            <LeftNavButton
              key={e.id}
              selected={active}
              onClick={() => onSelect(e.id)}
              variants={rowVariants}
              indicatorLayoutId="forecast-section-indicator"
            >
              {e.label}
            </LeftNavButton>
          );
        })}
      </motion.nav>
    </LayoutGroup>
  );
}
