import type { ReactNode } from "react";

interface PatternSectionProps {
  id: string;
  title: string;
  /** Where the rules live in docs/2. design/design-system.md, e.g. "§ 2 NudgeCard". */
  doc?: string;
  children: ReactNode;
}

/** One showcase entry: a title, its design-system.md section and the live examples. */
export function PatternSection({ id, title, doc, children }: PatternSectionProps) {
  return (
    <section id={id} className="scroll-mt-8 space-y-4">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="font-heading text-lg font-semibold text-foreground">{title}</h3>
        {doc && <p className="font-numeric text-2xs text-text-tertiary">design-system.md {doc}</p>}
      </div>
      {children}
    </section>
  );
}

/** A top-level group of entries, e.g. "Foundation". */
export function PatternGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-10">
      <h2 className="font-heading text-2xl font-bold text-foreground">{title}</h2>
      {children}
    </div>
  );
}

/** A one-line pointer for something the showcase deliberately does not render. */
export function DocPointer({ what, doc }: { what: string; doc: string }) {
  return (
    <p className="text-xs text-text-tertiary">
      Not shown: {what} — see <span className="font-numeric">{doc}</span>.
    </p>
  );
}
