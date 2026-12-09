import type { ReactNode } from "react";
import { PanelError } from "./PanelError";
import { SkeletonLoader } from "./SkeletonLoader";

/** The parts of a TanStack query result a panel's state depends on. */
export interface PanelQuery<T> {
  data: T | undefined;
  isLoading: boolean;
  isError: boolean;
  refetch: () => unknown;
}

interface PanelStateProps<T> {
  query: PanelQuery<T>;
  /** Which panel shape the skeleton and the error overlay take. */
  variant: "left" | "right" | "detail";
  /** Shown under "Failed to load", e.g. "Couldn't load this person." */
  errorMessage?: string;
  /** When given and true for the data, `empty` renders instead of `children`. */
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  /**
   * The loaded panel. Omit it to use PanelState only for the not-ready states:
   * `if (!query.data || query.isError) return <PanelState query={query} … />`.
   */
  children?: (data: T) => ReactNode;
}

/**
 * The loading, error and empty states of a panel, from its query.
 *
 * - Error: the panel's ghost skeleton under "Failed to load" and a Retry
 *   button that refetches. Data kept from an earlier load wins over a failed
 *   refetch, so a background error doesn't blank a panel that has content.
 * - Loading (or no data yet): the shimmer skeleton, announced as a status.
 * - Empty: `empty`, when `isEmpty` says so.
 */
export function PanelState<T>({
  query,
  variant,
  errorMessage,
  isEmpty,
  empty,
  children,
}: PanelStateProps<T>) {
  const { data, isLoading, isError, refetch } = query;

  if (isError && data === undefined) {
    return <PanelError variant={variant} onRetry={() => void refetch()} message={errorMessage} />;
  }
  if (isLoading || data === undefined) {
    return <SkeletonLoader variant={variant === "left" ? "left-panel" : "right-panel"} />;
  }
  if (isEmpty?.(data) && empty !== undefined) return <>{empty}</>;
  return <>{children?.(data) ?? null}</>;
}
