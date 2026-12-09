import { keepPreviousData, useQuery, useMutation } from "@tanstack/react-query";
import { plannerService } from "@/services/planner.service";
import { waterfallService } from "@/services/waterfall.service";
import { queryKeys } from "./queryKeys";

// ─── Queries ─────────────────────────────────────────────────────────────────

export function usePurchases(year: number) {
  return useQuery({
    queryKey: queryKeys.planner.purchases(year),
    queryFn: () => plannerService.listPurchases(year),
    // The year is chosen by the user: keep the last list up while the next loads.
    placeholderData: keepPreviousData,
  });
}

export function useYearBudget(year: number) {
  return useQuery({
    queryKey: queryKeys.planner.budget(year),
    queryFn: () => waterfallService.getYearBudget(year),
    placeholderData: keepPreviousData,
  });
}

// ─── Purchase Mutations ───────────────────────────────────────────────────────

export function useCreatePurchase() {
  return useMutation({
    mutationFn: (data: Parameters<typeof plannerService.createPurchase>[0]) =>
      plannerService.createPurchase(data),
    meta: {
      errorMessage: "Failed to create purchase",
      invalidates: [queryKeys.planner.purchasesPrefix],
    },
  });
}

export function useUpdatePurchase() {
  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: Parameters<typeof plannerService.updatePurchase>[1];
    }) => plannerService.updatePurchase(id, data),
    meta: {
      errorMessage: "Failed to update purchase",
      invalidates: [queryKeys.planner.purchasesPrefix],
    },
  });
}

export function useDeletePurchase() {
  return useMutation({
    mutationFn: (id: string) => plannerService.deletePurchase(id),
    meta: {
      errorMessage: "Failed to delete purchase",
      invalidates: [queryKeys.planner.purchasesPrefix],
    },
  });
}

// ─── Budget Mutation ──────────────────────────────────────────────────────────

export function useUpsertBudget(year: number) {
  return useMutation({
    mutationFn: (data: Parameters<typeof waterfallService.upsertYearBudget>[1]) =>
      waterfallService.upsertYearBudget(year, data),
    meta: {
      errorMessage: "Failed to update budget",
      invalidates: [queryKeys.planner.budget(year)],
    },
  });
}
