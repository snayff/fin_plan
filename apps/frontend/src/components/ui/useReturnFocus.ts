import { useLayoutEffect, useRef } from "react";

/**
 * Returns focus to whatever had it when a Radix dialog opened.
 *
 * Radix returns focus only to its own `Trigger`. The app's dialogs are
 * controlled by state instead, so without this focus falls to `<body>` on
 * close. Pass the result as the content's `onCloseAutoFocus`. The element is
 * captured in a layout effect, which runs before Radix moves focus into the
 * dialog. If the element has gone (say, the deleted row's button), Radix's
 * default applies.
 */
export function useReturnFocus(isOpen: boolean): (event: Event) => void {
  const returnFocusRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (isOpen && document.activeElement instanceof HTMLElement) {
      returnFocusRef.current = document.activeElement;
    }
  }, [isOpen]);

  return (event: Event) => {
    const el = returnFocusRef.current;
    if (el?.isConnected) {
      event.preventDefault();
      el.focus();
    }
  };
}
