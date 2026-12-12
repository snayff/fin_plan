import type { ReactNode } from "react";

interface RightPanelHeaderProps {
  title: ReactNode;
  /** Before the title, e.g. a mobile back button. */
  leading?: ReactNode;
  /** After the title: counts, totals, status icons. */
  meta?: ReactNode;
  /** Right-aligned controls, e.g. a `GhostAddButton`. */
  actions?: ReactNode;
}

/**
 * The right-panel header (design-system § 3.1): `px-4 py-3 border-b
 * border-foreground/5`, with the title in an `<h2>`.
 */
export function RightPanelHeader({ title, leading, meta, actions }: RightPanelHeaderProps) {
  return (
    <div className="flex items-center justify-between px-4 py-3 border-b border-foreground/5">
      <div className="flex items-center gap-3">
        {leading}
        <h2 className="font-heading text-base font-bold text-foreground">{title}</h2>
        {meta}
      </div>
      {actions && <div className="flex items-center gap-1.5">{actions}</div>}
    </div>
  );
}
