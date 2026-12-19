import { useState, useEffect } from "react";
import type { Variants } from "framer-motion";

const COLLAPSE_FADE = { duration: 0.2, ease: [0.25, 1, 0.5, 1] };

/**
 * Variants for content that opens from `height: 0` to `auto` (an accordion row,
 * an inline form). The root `MotionConfig` drops only transforms under reduced
 * motion, so height is handled here: it jumps, and the opacity still fades
 * (UI-008). On exit the fade runs first, then the height closes.
 */
export function collapseVariants(reduced: boolean): Variants {
  const enterHeight = reduced ? { duration: 0 } : COLLAPSE_FADE;
  const exitHeight = reduced ? { duration: 0, delay: COLLAPSE_FADE.duration } : COLLAPSE_FADE;
  return {
    initial: { height: 0, opacity: 0 },
    animate: {
      height: "auto",
      opacity: 1,
      transition: { height: enterHeight, opacity: COLLAPSE_FADE },
    },
    exit: {
      height: 0,
      opacity: 0,
      transition: { height: exitHeight, opacity: COLLAPSE_FADE },
    },
  };
}

export function useCollapseVariants(): Variants {
  return collapseVariants(usePrefersReducedMotion());
}

export function usePrefersReducedMotion(): boolean {
  const [prefersReduced, setPrefersReduced] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handler = (e: MediaQueryListEvent) => setPrefersReduced(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  return prefersReduced;
}
