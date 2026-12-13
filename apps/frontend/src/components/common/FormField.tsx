import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { cancelButtonClass, saveButtonClass } from "./formStyles";

interface FormFieldProps {
  label: ReactNode;
  /** Shows an aria-hidden asterisk; the input should carry its own required semantics. */
  required?: boolean;
  /** When given, the label is a <label for> the input with this id (id `<htmlFor>-label`). */
  htmlFor?: string;
  error?: string | null;
  /** Shown under the input while there is no error. */
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** A labelled form field: label (+ required marker), the input, then its error or hint. */
export function FormField({
  label,
  required,
  htmlFor,
  error,
  hint,
  className,
  children,
}: FormFieldProps) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <span className="label-chart">
        {htmlFor ? (
          <label id={`${htmlFor}-label`} htmlFor={htmlFor}>
            {label}
          </label>
        ) : (
          label
        )}
        {required && (
          <span className="text-text-muted" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </span>
      {children}
      {error ? <FieldError>{error}</FieldError> : hint}
    </div>
  );
}

export function FieldError({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("-mt-0.5 text-xs text-attention", className)}>{children}</p>;
}

interface FormActionsProps {
  onCancel: () => void;
  /** Omit to hide the save button. */
  onSave?: () => void;
  saveDisabled?: boolean;
  saveLabel?: ReactNode;
  onDelete?: () => void;
  /** The "Still correct ✓" staleness confirmation; omit to hide it. */
  onConfirm?: () => void;
  confirmDisabled?: boolean;
}

/** A form's action row: Cancel · [spacer] · Delete · Still correct · Save. */
export function FormActions({
  onCancel,
  onSave,
  saveDisabled,
  saveLabel = "Save",
  onDelete,
  onConfirm,
  confirmDisabled,
}: FormActionsProps) {
  return (
    <div className="flex items-center gap-2" data-testid="form-actions">
      <button type="button" onClick={onCancel} className={cancelButtonClass}>
        Cancel
      </button>
      <span className="flex-1" />
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          className="text-xs text-text-muted hover:text-destructive transition-colors"
        >
          Delete
        </button>
      )}
      {onConfirm && (
        <button
          type="button"
          onClick={onConfirm}
          disabled={confirmDisabled}
          className="rounded-md border border-page-accent/40 bg-page-accent/15 px-3 py-1 text-xs font-medium text-page-accent hover:bg-page-accent/25 transition-colors disabled:opacity-40"
        >
          Still correct ✓
        </button>
      )}
      {onSave && (
        <button type="button" onClick={onSave} disabled={saveDisabled} className={saveButtonClass}>
          {saveLabel}
        </button>
      )}
    </div>
  );
}
