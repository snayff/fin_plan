import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { queryKeys } from "./queryKeys";
import { periodDependents, tierItemDependents, allWaterfallDependents } from "./invalidation";
import type {
  CreatePeriodInput,
  UpdatePeriodInput,
  Frequency,
  IncomeSourceResponse,
  CommittedItemResponse,
  DiscretionaryItemResponse,
  WaterfallTier,
  ApiInput,
} from "@finplan/shared";

/** The body a tier item route takes, whichever tier it is called for. */
type CreateTierBody = ApiInput<`POST /api/waterfall/${WaterfallTier}`, "body">;
type UpdateTierBody = ApiInput<`PATCH /api/waterfall/${WaterfallTier}/:id`, "body">;

export function useWaterfallSummary() {
  return useQuery({
    queryKey: queryKeys.waterfall.summary,
    queryFn: () => api("GET /api/waterfall"),
  });
}

export function useFinancialSummary() {
  return useQuery({
    queryKey: queryKeys.waterfall.financialSummary,
    queryFn: () => api("GET /api/waterfall/financial-summary"),
  });
}

export function useSubcategories(tier: WaterfallTier) {
  return useQuery({
    queryKey: queryKeys.waterfall.subcategories(tier),
    queryFn: () => api("GET /api/waterfall/subcategories/:tier", { params: { tier } }),
    staleTime: 10 * 60 * 1000,
  });
}

export function useCreateItem(tier: WaterfallTier) {
  return useMutation({
    mutationFn: (data: Record<string, unknown>) => {
      // The shared item form emits `spendType`; income stores the same
      // frequency values under `frequency`.
      const { spendType, ...rest } = data;
      const body =
        tier === "income"
          ? { ...rest, frequency: (spendType as Frequency | undefined) ?? "monthly" }
          : data;
      return api(`POST /api/waterfall/${tier}`, { body: body as CreateTierBody });
    },
    meta: { errorMessage: "Failed to save item", invalidates: tierItemDependents(tier) },
  });
}

export function useConfirmWaterfallItem(tier: WaterfallTier, id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api(`POST /api/waterfall/${tier}/:id/confirm`, { params: { id } }),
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
      return api(`DELETE /api/waterfall/${tier}/:id`, { params: { id } });
    },
    meta: { errorMessage: "Failed to delete item", invalidates: tierItemDependents(tier) },
  });
}

export function useTierUpdateItem(tier: WaterfallTier, id: string) {
  return useMutation({
    mutationFn: (data: Record<string, unknown>) => {
      // Income stores the frequency as `frequency`, but the shared item form
      // emits `spendType`. Rename it so the change is not silently dropped by
      // the income update schema (which has no `spendType` field).
      const { spendType, ...rest } = data;
      const body =
        tier === "income"
          ? { ...rest, ...(spendType !== undefined ? { frequency: spendType as Frequency } : {}) }
          : data;
      return api(`PATCH /api/waterfall/${tier}/:id`, {
        params: { id },
        body: body as UpdateTierBody,
      });
    },
    meta: { errorMessage: "Failed to update item", invalidates: tierItemDependents(tier) },
  });
}

export interface TierItemRow {
  id: string;
  name: string;
  amount: number;
  spendType: Frequency;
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

/** A tier item as the API sends it (dates are ISO strings). */
type TierItemSource = IncomeSourceResponse | CommittedItemResponse | DiscretionaryItemResponse;

function mapTierItem(r: TierItemSource, spendType: Frequency): TierItemRow {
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
  const rows = await api(`GET /api/waterfall/${tier}`);
  return rows.map((r) => mapTierItem(r, "frequency" in r ? r.frequency : r.spendType));
}

export function useTierItems(tier: WaterfallTier) {
  return useQuery({
    queryKey: queryKeys.waterfall.tierItems(tier),
    queryFn: () => fetchTierItems(tier),
  });
}

export function useCreateSubcategory(tier: WaterfallTier) {
  return useMutation({
    mutationFn: (name: string) =>
      api("POST /api/waterfall/subcategories/:tier", { params: { tier }, body: { name } }),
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
    queryFn: () =>
      api("GET /api/waterfall/periods/:itemType/:itemId", { params: { itemType, itemId } }),
    enabled: !!itemId,
  });
}

export function useCreatePeriod(itemType: string, itemId: string) {
  return useMutation({
    mutationFn: (data: Omit<CreatePeriodInput, "itemType" | "itemId">) =>
      api("POST /api/waterfall/periods", {
        body: { ...data, itemType, itemId } as CreatePeriodInput,
      }),
    meta: {
      errorMessage: "Failed to create period",
      invalidates: periodDependents(itemType, itemId),
    },
  });
}

export function useUpdatePeriod(itemType: string, itemId: string) {
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdatePeriodInput }) =>
      api("PATCH /api/waterfall/periods/:id", { params: { id }, body: data }),
    meta: {
      errorMessage: "Failed to update period",
      invalidates: periodDependents(itemType, itemId),
    },
  });
}

export function useDeletePeriod(itemType: string, itemId: string) {
  return useMutation({
    mutationFn: (periodId: string) =>
      api("DELETE /api/waterfall/periods/:id", { params: { id: periodId } }),
    meta: {
      errorMessage: "Failed to delete period",
      invalidates: periodDependents(itemType, itemId),
    },
  });
}

export function useDeleteAllWaterfall() {
  return useMutation({
    mutationFn: () => api("DELETE /api/waterfall/all", { body: { confirm: true } }),
    meta: { invalidates: allWaterfallDependents },
  });
}
