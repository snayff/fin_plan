// Intl.NumberFormat is costly to build, so keep one per pence setting.
const wholePounds = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const withPence = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Format a GBP amount. Components should use `useFormatCurrency()`, which
 * supplies `showPence` from the household settings.
 */
export const formatCurrency = (n: number, showPence: boolean): string =>
  (showPence ? withPence : wholePounds).format(n);

export const formatPct = (n: number): string => `${n.toFixed(2)}%`;

/** A count with its noun, pluralised with "s": "1 item", "3 items". */
export function countLabel(count: number, noun: string): string {
  return `${count} ${noun}${count !== 1 ? "s" : ""}`;
}
