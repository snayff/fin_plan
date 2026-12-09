import { useAnimatedValue } from "@/hooks/useAnimatedValue";
import { useFormatCurrency, useShowPence } from "@/hooks/useFormatCurrency";

interface AnimatedCurrencyProps {
  value: number;
}

/**
 * Renders a currency value that lerps smoothly when changed.
 * Drop-in replacement for `formatCurrency(value)` in JSX.
 */
export function AnimatedCurrency({ value }: AnimatedCurrencyProps) {
  const formatCurrency = useFormatCurrency();
  const showPence = useShowPence();
  const display = useAnimatedValue(value, showPence ? 2 : 0);
  return <>{formatCurrency(display)}</>;
}
