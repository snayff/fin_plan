/**
 * ConfirmDialog — the one confirmation dialog. Every "are you sure?" prompt in
 * the app goes through it, so focus handling lives in one place.
 *
 * Built on Radix AlertDialog, which provides:
 * - a focus trap while open (Tab cycles inside the dialog);
 * - initial focus on Cancel, the safe choice;
 * - Escape to cancel, and an accessible name and description from the title
 *   and message;
 * - focus returned to whatever had it before opening (normally the trigger).
 *   Radix only does this for its own Trigger, so `useReturnFocus` does it.
 *
 * The dialog is controlled: confirming does not close it. The parent closes it
 * by setting `isOpen` to false, usually once the action succeeds, so an async
 * action can show `isLoading` and the dialog stays open if it fails.
 */
import type { ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./alert-dialog";
import { cn } from "../../lib/utils";
import { useReturnFocus } from "./useReturnFocus";

interface ConfirmDialogProps {
  isOpen: boolean;
  /** Cancel, Escape or a click outside. */
  onClose: () => void;
  /**
   * Runs on confirm. A returned promise's rejection is swallowed: mutation
   * errors are already reported by the global mutation handler.
   */
  onConfirm: () => void | Promise<unknown>;
  title: string;
  message: ReactNode;
  /** Extra body content below the message, such as a destination picker. */
  children?: ReactNode;
  confirmText?: string;
  cancelText?: string;
  /** Label on the confirm button while `isLoading`. */
  loadingText?: string;
  isLoading?: boolean;
  /** Disables confirm, for example until a required choice is made. */
  confirmDisabled?: boolean;
  variant?: "danger" | "warning" | "info";
  className?: string;
}

const VARIANT_STYLES = {
  danger: "bg-destructive hover:bg-destructive/90 text-destructive-foreground",
  warning: "bg-attention hover:bg-attention/90 text-foreground",
  info: "bg-primary hover:bg-primary-hover text-primary-foreground",
} as const;

export default function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  children,
  confirmText = "Confirm",
  cancelText = "Cancel",
  loadingText = "Processing...",
  isLoading = false,
  confirmDisabled = false,
  variant = "warning",
  className,
}: ConfirmDialogProps) {
  const returnFocus = useReturnFocus(isOpen);

  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AlertDialogContent className={className} onCloseAutoFocus={returnFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {/* A div, not Radix's <p>: messages may hold lists. */}
          <AlertDialogDescription asChild>
            <div>{message}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isLoading}>{cancelText}</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              // Radix closes on Action by default; the parent decides instead.
              e.preventDefault();
              void Promise.resolve(onConfirm()).catch(() => {});
            }}
            disabled={isLoading || confirmDisabled}
            className={cn(VARIANT_STYLES[variant])}
          >
            {isLoading ? loadingText : confirmText}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
