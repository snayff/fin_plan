import type { ReactNode } from "react";

interface BreadcrumbProps {
  /** The level above, which the back button returns to. */
  parent: string;
  /** Where the user is now. Not clickable. */
  current: ReactNode;
  onBack: () => void;
  backTestId?: string;
}

/**
 * The right-panel breadcrumb header (design-system § Breadcrumb):
 * `← Parent / Current`, at most two segments. The back button returns to the
 * parent list; the current segment is the page's location.
 */
export function Breadcrumb({ parent, current, onBack, backTestId }: BreadcrumbProps) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex items-center gap-2 px-4 py-3 border-b border-foreground/5 text-sm text-muted-foreground"
    >
      <button
        type="button"
        onClick={onBack}
        data-testid={backTestId}
        className="flex items-center gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span aria-hidden="true">←</span>
        {parent}
      </button>
      <span aria-hidden="true">/</span>
      <span aria-current="page" className="text-foreground font-medium">
        {current}
      </span>
    </nav>
  );
}
