/**
 * Modal — the form modal, for content that is not a yes/no confirmation (use
 * `ConfirmDialog` for those). It renders as a centred dialog on desktop and a
 * bottom sheet on mobile (`ResponsiveDialogContent`). Radix Dialog traps focus, closes on Escape or an
 * outside click, and is named by its title; `useReturnFocus` sends focus back
 * to the element that opened it.
 */
import { ReactNode } from "react";
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from "./dialog";
import { ResponsiveDialogContent } from "./responsive-dialog";
import { useReturnFocus } from "./useReturnFocus";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  /**
   * Accessible description for the dialog. When provided it renders as visible
   * body text; when omitted a generic sr-only fallback keeps the dialog
   * labelled for assistive tech.
   */
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}

export default function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  className,
}: ModalProps) {
  const returnFocus = useReturnFocus(isOpen);
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <ResponsiveDialogContent
        className={className ?? "sm:max-w-[500px]"}
        onCloseAutoFocus={returnFocus}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? (
            <DialogDescription>{description}</DialogDescription>
          ) : (
            <DialogDescription className="sr-only">{title}</DialogDescription>
          )}
        </DialogHeader>
        <div className="mt-4">{children}</div>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
