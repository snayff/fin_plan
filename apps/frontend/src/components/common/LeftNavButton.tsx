import type { ReactNode } from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "@/utils/motion";

/** The accent classes a nav button uses. A tier's `TierConfig` fits this shape. */
export interface NavAccent {
  textClass: string;
  hoverBgClass: string;
  selectedBgClass: string;
  borderClass: string;
}

/** The default accent, for non-tier pages. */
const PAGE_ACCENT: NavAccent = {
  textClass: "text-page-accent",
  hoverBgClass: "hover:bg-page-accent/5",
  selectedBgClass: "bg-page-accent/14",
  borderClass: "border-page-accent",
};

// ease-in-out-cubic: the indicator moves while it stays on screen (design-system.md § 4.8).
const INDICATOR_TRANSITION = { duration: 0.22, ease: [0.65, 0, 0.35, 1] } as const;

interface LeftNavButtonProps extends Omit<
  HTMLMotionProps<"button">,
  "children" | "onClick" | "type"
> {
  selected: boolean;
  onClick: () => void;
  /** The label, plus any badge that sits beside it. */
  children: ReactNode;
  /** Right-aligned content, usually an amount. */
  trailing?: ReactNode;
  accent?: NavAccent;
  /**
   * Share one id across a list and the selection indicator slides between
   * buttons. Without it (or with reduced motion) the indicator just appears.
   */
  indicatorLayoutId?: string;
}

/**
 * A left-panel nav button (design-system § 3.1): `px-4 py-2.5`, the accent
 * indicator (`bg-{accent}/14 border-l-2 border-{accent} rounded-r-sm`) when
 * selected, and one keyboard focus ring for every left panel.
 *
 * It is a motion button, so a list can pass stagger `variants`.
 */
export function LeftNavButton({
  selected,
  onClick,
  children,
  trailing,
  accent = PAGE_ACCENT,
  indicatorLayoutId,
  className,
  ...rest
}: LeftNavButtonProps) {
  const reduced = usePrefersReducedMotion();
  const indicatorClass = cn(
    "absolute inset-0 border-l-2 rounded-r-sm",
    accent.selectedBgClass,
    accent.borderClass
  );

  return (
    <motion.button
      type="button"
      aria-current={selected ? "true" : undefined}
      onClick={onClick}
      className={cn(
        "relative flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        selected
          ? cn("font-medium", accent.textClass)
          : cn("text-foreground/60", accent.hoverBgClass),
        className
      )}
      {...rest}
    >
      {selected &&
        (indicatorLayoutId && !reduced ? (
          <motion.div
            layoutId={indicatorLayoutId}
            className={indicatorClass}
            transition={INDICATOR_TRANSITION}
          />
        ) : (
          <div className={indicatorClass} />
        ))}
      <span className="relative z-10 flex min-w-0 flex-1 items-center gap-2">{children}</span>
      {trailing !== undefined && (
        <span className="relative z-10 font-numeric text-xs text-foreground/50">{trailing}</span>
      )}
    </motion.button>
  );
}
