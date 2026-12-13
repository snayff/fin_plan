import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { queryKeys } from "./queryKeys";
import { utcDaysUntil } from "@/utils/dates";
import type {
  CashflowShortfall,
  CashflowShortfallQuery,
  ShortfallItem,
  ShortfallTierKey,
} from "@finplan/shared";

const fetchShortfall = (windowDays: number | undefined) =>
  api("GET /api/cashflow/shortfall", { query: { windowDays } });

export function useShortfall(query: CashflowShortfallQuery = { windowDays: 30 }) {
  return useQuery({
    queryKey: queryKeys.cashflow.shortfallQuery(query),
    queryFn: () => fetchShortfall(query.windowDays),
    placeholderData: keepPreviousData,
  });
}

interface UseTierShortfallOptions {
  isSnapshot?: boolean;
  windowDays?: number;
}

export interface TierShortfallResult {
  items: ShortfallItem[];
  count: number;
  daysToFirst: number | null;
  balanceToday: number;
  lowest: CashflowShortfall["lowest"] | null;
  isLive: boolean;
}

export function useTierShortfall(
  tierKey: ShortfallTierKey,
  options: UseTierShortfallOptions = {}
): TierShortfallResult {
  const isSnapshot = options.isSnapshot ?? false;
  const windowDays = options.windowDays ?? 30;
  const enabled = !isSnapshot;

  const query = useQuery({
    queryKey: queryKeys.cashflow.shortfallQuery({ windowDays }),
    queryFn: () => fetchShortfall(windowDays),
    enabled,
  });

  return useMemo<TierShortfallResult>(() => {
    if (!enabled || !query.data || query.data.linkedAccountCount === 0) {
      return {
        items: [],
        count: 0,
        daysToFirst: null,
        balanceToday: query.data?.balanceToday ?? 0,
        lowest: query.data?.lowest ?? null,
        isLive: false,
      };
    }
    const items = query.data.items.filter((i) => i.tierKey === tierKey);
    const daysToFirst = items[0] ? utcDaysUntil(items[0].dueDate) : null;
    return {
      items,
      count: items.length,
      daysToFirst,
      balanceToday: query.data.balanceToday,
      lowest: query.data.lowest,
      isLive: items.length > 0,
    };
  }, [enabled, query.data, tierKey]);
}
