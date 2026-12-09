import { useQuery, useMutation } from "@tanstack/react-query";
import { waterfallService } from "@/services/waterfall.service";
import { queryKeys } from "./queryKeys";
import type {
  BatchSaveSubcategoriesInput,
  ResetSubcategoriesInput,
  WaterfallTier,
} from "@finplan/shared";

export function useSubcategoryCounts(tier: WaterfallTier) {
  return useQuery({
    queryKey: queryKeys.subcategorySettings.counts(tier),
    queryFn: () => waterfallService.getSubcategoryCounts(tier),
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
      waterfallService.saveSubcategories(tier, data),
    meta: { errorMessage: "Failed to save subcategories", invalidates: subcategoryDependents },
  });
}

export function useResetSubcategories() {
  return useMutation({
    mutationFn: (data: ResetSubcategoriesInput) => waterfallService.resetSubcategories(data),
    meta: { errorMessage: "Failed to reset subcategories", invalidates: subcategoryDependents },
  });
}
