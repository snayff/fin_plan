import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { waterfallService } from "@/services/waterfall.service";
import { queryKeys } from "./queryKeys";
import { periodDependents, tierItemDependents, waterfallDependents, allWaterfallDependents } from "./invalidation";
import type {
  CreatePeriodInput,
  UpdatePeriodInput,
  SpendType,
  IncomeFrequency,
  CreateIncomeSourceInput,
  UpdateIncomeSourceInput,
  CreateCommittedItemInput,
  UpdateCommittedItemInput,
  CreateDiscretionaryItemInput,
  UpdateDiscretionaryItemInput,
  IncomeSourceResponse,
  CommittedItemResponse,
  DiscretionaryItemResponse,
  WaterfallTier,
} from "@finplan/shared";

/**
 * Union of tier item response shapes. The waterfall mutation hooks below switch
 * across tiers, so React Query cannot infer a single `TData`. None of them
 * consume the mutation result (they only invalidate queries), so `TData` is
 * pinned to this union. Yearly maps to the committed shape and savings to the
 * discretionary shape server-side, so no extra members are needed.
 */
type WaterfallItemResponse =
  IncomeSourceResponse | CommittedItemResponse | DiscretionaryItemResponse;

export function useWaterfallSummary() {
  return useQuery({
    queryKey: queryKeys.waterfall.summary,
    queryFn: waterfallService.getSummary,
  });
}

export function useFinancialSummary() {
  return useQuery({
    queryKey: queryKeys.waterfall.financialSummary,
    queryFn: waterfallService.getFinancialSummary,
  });
}

export function useItemHistory(type: string, id: string) {
  return useQuery({
    queryKey: queryKeys.waterfall.history(type, id),
    queryFn: () => waterfallService.getHistory(type, id),
    enabled: !!id,
  });
}

type WaterfallItemType =
  | "income_source"
  | "committed_bill"
  | "yearly_bill"
  | "discretionary_category"
  | "savings_allocation";

function typeToUrlSegment(type: string): string {
  const map: Record<string, string> = {
    income_source: "income",
    committed_bill: "committed",
    yearly_bill: "yearly",
    discretionary_category: "discretionary",
    savings_allocation: "savings",
  };
  return map[type] ?? type;
}

export function useConfirmItem() {
  return useMutation<WaterfallItemResponse, Error, { type: WaterfallItemType; id: string }>({
    mutationFn: ({ type, id }) => {
      const segment = typeToUrlSegment(type);
      switch (segment) {
        case "income":
          return waterfallService.confirmIncome(id);
        case "committed":
          return waterfallService.confirmCommitted(id);
        case "yearly":
          return waterfallService.confirmYearly(id);
        case "discretionary":
          return waterfallService.confirmDiscretionary(id);
        case "savings":
          return waterfallService.confirmSavings(id);
        default:
          return Promise.reject(new Error(`Unknown type: ${type}`));
      }
    },
    // Confirming only bumps lastReviewedAt — no monetary value changes — so we
    // refresh the review-state surfaces only. Invalidating financial-summary,
    // forecast, or cashflow here would trigger needless refetches of unchanged
    // data (see PERF-3).
    meta: { errorMessage: "Failed to confirm item", invalidates: [queryKeys.waterfall.summary] },
  });
}

export function useUpdateItem() {
  return useMutation<
    WaterfallItemResponse,
    Error,
    { type: WaterfallItemType; id: string; data: { name?: string } }
  >({
    mutationFn: ({ type, id, data }) => {
      const segment = typeToUrlSegment(type);
      switch (segment) {
        case "income":
          return waterfallService.updateIncome(id, data);
        case "committed":
          return waterfallService.updateCommitted(id, data);
        case "yearly":
          return waterfallService.updateYearly(id, data);
        case "discretionary":
          return waterfallService.updateDiscretionary(id, data);
        case "savings":
          return waterfallService.updateSavings(id, data);
        default:
          return Promise.reject(new Error(`Unknown type: ${type}`));
      }
    },
    meta: {
      errorMessage: "Failed to update item",
      invalidates: [...waterfallDependents, queryKeys.waterfall.tierItemsAll],
    },
  });
}

export function useSubcategories(tier: WaterfallTier) {
  return useQuery({
    queryKey: queryKeys.waterfall.subcategories(tier),
    queryFn: () => waterfallService.getSubcategories(tier),
    staleTime: 10 * 60 * 1000,
  });
}

const spendTypeToFrequency: Record<string, IncomeFrequency> = {
  monthly: "monthly",
  yearly: "annual",
  weekly: "weekly",
  quarterly: "quarterly",
  one_off: "one_off",
};

export function useCreateItem(tier: WaterfallTier) {
  return useMutation<WaterfallItemResponse, Error, Record<string, unknown>>({
    mutationFn: (data) => {
      if (tier === "income") {
        const { spendType, ...rest } = data;
        return waterfallService.createIncome({
          ...rest,
          frequency: spendTypeToFrequency[spendType as string] ?? "monthly",
        } as CreateIncomeSourceInput);
      }
      if (tier === "committed")
        return waterfallService.createCommitted(data as CreateCommittedItemInput);
      return waterfallService.createDiscretionary(data as CreateDiscretionaryItemInput);
    },
    meta: { errorMessage: "Failed to save item", invalidates: tierItemDependents(tier) },
  });
}

export function useConfirmWaterfallItem(tier: WaterfallTier, id: string) {
  const qc = useQueryClient();
  return useMutation<WaterfallItemResponse, Error, void, { snapshot: TierItemRow[] | undefined }>({
    mutationFn: () => {
      if (tier === "income") return waterfallService.confirmIncome(id);
      if (tier === "committed") return waterfallService.confirmCommitted(id);
      return waterfallService.confirmDiscretionary(id);
    },
    onMutate: async () => {
      const itemsKey = queryKeys.waterfall.tierItems(tier);
      await qc.cancelQueries({ queryKey: itemsKey });
      const snapshot = qc.getQueryData<TierItemRow[]>(itemsKey);
      if (snapshot) {
        const now = new Date();
        qc.setQueryData<TierItemRow[]>(itemsKey, (prev) =>
          (prev ?? []).map((r) => (r.id === id ? { ...r, lastReviewedAt: now } : r))
        );
      }
      return { snapshot };
    },
    onError: (_error: unknown, _vars, ctx) => {
      if (ctx?.snapshot) {
        qc.setQueryData(queryKeys.waterfall.tierItems(tier), ctx.snapshot);
      }
    },
    // Confirming only bumps lastReviewedAt — no monetary value changes — so we
    // refresh the review-state surfaces only (summary + the tier-items row).
    // financial-summary/forecast/cashflow are intentionally left untouched
    // (see PERF-3).
    meta: {
      errorMessage: "Failed to confirm item",
      invalidates: [queryKeys.waterfall.summary, queryKeys.waterfall.tierItems(tier)],
    },
  });
}

export function useDeleteItem(tier: WaterfallTier, id: string) {
  return useMutation({
    mutationFn: () => {
      if (!id) return Promise.reject(new Error("No item ID provided for delete"));
      if (tier === "income") return waterfallService.deleteIncome(id);
      if (tier === "committed") return waterfallService.deleteCommitted(id);
      return waterfallService.deleteDiscretionary(id);
    },
    meta: { errorMessage: "Failed to delete item", invalidates: tierItemDependents(tier) },
  });
}

export function useTierUpdateItem(tier: WaterfallTier, id: string) {
  return useMutation<WaterfallItemResponse, Error, Record<string, unknown>>({
    mutationFn: (data) => {
      if (tier === "income") {
        // Income is modelled with `frequency`, but the shared item form emits
        // `spendType`. Translate it so the change is not silently dropped by the
        // income update schema (which has no `spendType` field).
        const { spendType, ...rest } = data;
        return waterfallService.updateIncome(id, {
          ...rest,
          ...(spendType !== undefined
            ? { frequency: spendTypeToFrequency[spendType as string] ?? "monthly" }
            : {}),
        } as UpdateIncomeSourceInput);
      }
      if (tier === "committed")
        return waterfallService.updateCommitted(id, data as UpdateCommittedItemInput);
      return waterfallService.updateDiscretionary(id, data as UpdateDiscretionaryItemInput);
    },
    meta: { errorMessage: "Failed to update item", invalidates: tierItemDependents(tier) },
  });
}

export interface TierItemRow {
  id: string;
  name: string;
  amount: number;
  spendType: SpendType;
  subcategoryId: string;
  notes: string | null;
  /** Required for income/committed; nullable for discretionary (only set on one_off). */
  dueDate: Date | null;
  lastReviewedAt: Date;
  createdAt: Date;
  sortOrder: number;
  /** References Member.id. null = no specific member ("Household"). */
  memberId: string | null;
  lifecycleState?: "active" | "future" | "expired";
  periods?: Array<{
    id: string;
    startDate: Date;
    endDate: Date | null;
    amount: number;
    /** Payment date from this period on; null keeps the item's own dueDate. */
    dueDate: Date | null;
  }>;
  nextPeriod?: { amount: number; startDate: Date } | null;
  /** Populated for discretionary items in the Savings subcategory. */
  linkedAccountId?: string | null;
  linkedAccount?: { id: string; name: string; type: string } | null;
  /** Synced from a planner (e.g. the Gift Planner) — read-only in the tier UI. */
  isPlannerOwned?: boolean;
  /** Income tier only — e.g. "salary", "dividends". */
  incomeType?: string;
}

function normaliseIncomeFrequency(frequency: string): SpendType {
  if (frequency === "annual") return "yearly";
  if (frequency === "one_off") return "one_off";
  if (frequency === "weekly") return "weekly";
  if (frequency === "quarterly") return "quarterly";
  return "monthly";
}

/** A tier item as the API sends it (dates are ISO strings). */
type TierItemSource = IncomeSourceResponse | CommittedItemResponse | DiscretionaryItemResponse;

function mapTierItem(r: TierItemSource, spendType: SpendType): TierItemRow {
  const periods = r.periods.map((p) => ({
    id: p.id,
    startDate: new Date(p.startDate),
    endDate: p.endDate ? new Date(p.endDate) : null,
    amount: p.amount,
    dueDate: p.dueDate ? new Date(p.dueDate) : null,
  }));

  // Find next future period for scheduled change indicator
  const now = new Date();
  const nextPeriod = periods.find((p) => p.startDate > now) ?? null;

  // A period can move the payment date (inherited by later periods), so the
  // date in force today is the latest period dueDate that has started.
  let dueDate: Date | null = r.dueDate ? new Date(r.dueDate) : null;
  for (const p of periods) {
    if (p.startDate > now) break;
    if (p.dueDate) dueDate = p.dueDate;
  }

  return {
    id: r.id,
    name: r.name,
    amount: r.amount,
    spendType,
    subcategoryId: r.subcategoryId,
    notes: r.notes,
    dueDate,
    lastReviewedAt: new Date(r.lastReviewedAt),
    createdAt: new Date(r.createdAt),
    sortOrder: r.sortOrder,
    memberId: r.memberId,
    lifecycleState: r.lifecycleState,
    periods,
    nextPeriod,
    linkedAccountId: "linkedAccountId" in r ? r.linkedAccountId : null,
    linkedAccount: "linkedAccount" in r ? r.linkedAccount : null,
    isPlannerOwned: "isPlannerOwned" in r && r.isPlannerOwned,
    ...("incomeType" in r ? { incomeType: r.incomeType } : {}),
  };
}

async function fetchTierItems(tier: WaterfallTier): Promise<TierItemRow[]> {
  if (tier === "income") {
    const rows = await waterfallService.listIncome();
    return rows.map((r) => mapTierItem(r, normaliseIncomeFrequency(r.frequency)));
  }
  if (tier === "committed") {
    const rows = await waterfallService.listCommitted();
    return rows.map((r) => mapTierItem(r, r.spendType));
  }
  // discretionary
  const rows = await waterfallService.listDiscretionary();
  return rows.map((r) => mapTierItem(r, r.spendType));
}

export function useTierItems(tier: WaterfallTier) {
  return useQuery({
    queryKey: queryKeys.waterfall.tierItems(tier),
    queryFn: () => fetchTierItems(tier),
  });
}

export function useCreateSubcategory(tier: WaterfallTier) {
  return useMutation({
    mutationFn: (name: string) => waterfallService.createSubcategory(tier, name),
    meta: {
      errorMessage: "Failed to create subcategory",
      invalidates: [queryKeys.waterfall.subcategories(tier), queryKeys.waterfall.summary],
    },
  });
}

export function useFullWaterfall() {
  const summary = useWaterfallSummary();
  const incomeSubs = useSubcategories("income");
  const committedSubs = useSubcategories("committed");
  const discretionarySubs = useSubcategories("discretionary");
  const incomeItems = useTierItems("income");
  const committedItems = useTierItems("committed");
  const discretionaryItems = useTierItems("discretionary");

  return {
    summary,
    subcategories: {
      income: incomeSubs.data ?? [],
      committed: committedSubs.data ?? [],
      discretionary: discretionarySubs.data ?? [],
    },
    items: {
      income: incomeItems.data ?? [],
      committed: committedItems.data ?? [],
      discretionary: discretionaryItems.data ?? [],
    },
    isLoading:
      summary.isLoading ||
      incomeSubs.isLoading ||
      committedSubs.isLoading ||
      discretionarySubs.isLoading ||
      incomeItems.isLoading ||
      committedItems.isLoading ||
      discretionaryItems.isLoading,
    isError:
      summary.isError ||
      incomeSubs.isError ||
      committedSubs.isError ||
      discretionarySubs.isError ||
      incomeItems.isError ||
      committedItems.isError ||
      discretionaryItems.isError,
  };
}

// ─── Period hooks ─────────────────────────────────────────────────────────────

export function usePeriods(itemType: string, itemId: string) {
  return useQuery({
    queryKey: queryKeys.periods.list(itemType, itemId),
    queryFn: () => waterfallService.listPeriods(itemType, itemId),
    enabled: !!itemId,
  });
}

export function useCreatePeriod(itemType: string, itemId: string) {
  return useMutation({
    mutationFn: (data: Omit<CreatePeriodInput, "itemType" | "itemId">) =>
      waterfallService.createPeriod({ ...data, itemType, itemId } as CreatePeriodInput),
    meta: { errorMessage: "Failed to create period", invalidates: periodDependents(itemType, itemId) },
  });
}

export function useUpdatePeriod(itemType: string, itemId: string) {
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdatePeriodInput }) =>
      waterfallService.updatePeriod(id, data),
    meta: { errorMessage: "Failed to update period", invalidates: periodDependents(itemType, itemId) },
  });
}

export function useDeletePeriod(itemType: string, itemId: string) {
  return useMutation({
    mutationFn: (periodId: string) => waterfallService.deletePeriod(periodId),
    meta: { errorMessage: "Failed to delete period", invalidates: periodDependents(itemType, itemId) },
  });
}

export function useDeleteAllWaterfall() {
  return useMutation({
    mutationFn: () => waterfallService.deleteAll(),
    meta: { invalidates: allWaterfallDependents },
  });
}
