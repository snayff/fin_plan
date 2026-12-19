import { useState } from "react";

/**
 * The current value, or the last defined one once it goes away. A confirm
 * dialog uses it so its text keeps the item's name while it fades out, after
 * the item has been deleted or the dialog's id cleared.
 */
export function useRetained<T>(value: T | undefined): T | undefined {
  const [kept, setKept] = useState(value);
  // Derived state, updated during render (react.dev: "storing information from
  // previous renders"); it settles once `kept` matches.
  if (value !== undefined && value !== kept) setKept(value);
  return value ?? kept;
}
