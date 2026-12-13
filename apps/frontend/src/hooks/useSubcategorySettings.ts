import { useQuery, useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { queryKeys } from "./queryKeys";
import type {
  BatchSaveSubcategoriesInput,
  ResetSubcategoriesInput,
  WaterfallTier,
} from "@finplan/shared";

export function useSubcategoryCounts(tier: WaterfallTier) {
  return useQuery({
    queryKey: queryKeys.subcategorySettings.counts(tier),
    queryFn: () => api("GET /api/waterfall/subcategories/:tier/counts", { params: { tier } }),
  });
}

/**
 * Saving or resetting subcategories can move items between them (and rename
 * them), so every tier's subcategories, counts, items and the summary refresh.
 */
const subcategoryDependents = [
  queryKeys.waterfall.all,
  queryKeys.subcategorySettings.countsAll,
] as const;

export function useSaveSubcategories() {
  return useMutation({
    mutationFn: ({ tier, data }: { tier: WaterfallTier; data: BatchSaveSubcategoriesInput }) =>
      api("PUT /api/waterfall/subcategories/:tier", { params: { tier }, body: data }),
    meta: { errorMessage: "Failed to save subcategories", invalidates: subcategoryDependents },
  });
}

export function useResetSubcategories() {
  return useMutation({
    mutationFn: (body: ResetSubcategoriesInput) =>
      api("POST /api/waterfall/subcategories/reset", { body }),
    meta: { errorMessage: "Failed to reset subcategories", invalidates: subcategoryDependents },
  });
}
