import { cn } from "@/lib/utils";

/** Class strings shared by the inline panel forms (assets, accounts, items, gifts). */
export const inputClass =
  "rounded-md border border-foreground/10 bg-foreground/[0.04] px-3 py-1.5 text-sm text-text-secondary placeholder:italic placeholder:text-text-muted focus:outline-none focus:border-page-accent/60";

export const selectTriggerClass =
  "h-auto rounded-md border-foreground/10 bg-foreground/[0.04] py-1.5 text-sm focus:ring-page-accent/40";

/** The left-bordered panel an inline form sits in; add the accent border colour. */
export const formPanelClass =
  "border-t border-foreground/5 bg-foreground/[0.02] py-3 pr-4 flex flex-col gap-3 border-l-2 pl-indent";

export const cancelButtonClass =
  "rounded-md border border-foreground/10 px-3 py-1 text-xs text-text-tertiary hover:bg-foreground/5 transition-colors";

export const saveButtonClass =
  "rounded-md px-3 py-1 text-xs font-medium transition-colors bg-page-accent/20 text-page-accent hover:bg-page-accent/30 disabled:cursor-not-allowed disabled:opacity-40";

/** The compact Add/Set button of a sub-editor row (periods, valuations). */
export const rowSaveButtonClass = cn(saveButtonClass, "px-2");

/** The text-only Cancel of a sub-editor row. */
export const rowCancelButtonClass =
  "px-1 py-1 text-xs text-text-muted hover:text-text-secondary transition-colors";

/** An input's classes, with the attention border when the field has an error. */
export function fieldClass(error?: string | null, ...extra: string[]): string {
  return cn(inputClass, ...extra, error && "border-attention/60");
}

/** Parses a typed amount, ignoring "£", thousands separators and spaces. NaN if invalid. */
export function parseCurrency(raw: string): number {
  return parseFloat(raw.replace(/[£,\s]/g, ""));
}
