import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PatternExampleProps {
  label: string;
  children: ReactNode;
  className?: string;
}

/** A labelled frame around a live example of a real component. */
export function PatternExample({ label, children, className }: PatternExampleProps) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-xs font-medium text-text-tertiary">{label}</p>
      <div className={cn("rounded-lg border border-border bg-card p-4", className)}>{children}</div>
    </div>
  );
}
