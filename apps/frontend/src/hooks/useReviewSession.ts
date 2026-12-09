import { useQuery, useMutation } from "@tanstack/react-query";
import { reviewSessionService } from "@/services/review-session.service";
import { waterfallService } from "@/services/waterfall.service";
import { queryKeys } from "./queryKeys";

// ─── Session hooks ─────────────────────────────────────────────────────────────

export function useReviewSession() {
  return useQuery({
    queryKey: queryKeys.reviewSession,
    queryFn: reviewSessionService.getSession,
  });
}

export function useCreateReviewSession() {
  return useMutation({
    mutationFn: () => reviewSessionService.createSession(),
    meta: { errorMessage: "Failed to start review", invalidates: [queryKeys.reviewSession] },
  });
}

export function useUpdateReviewSession() {
  return useMutation({
    mutationFn: (data: Parameters<typeof reviewSessionService.updateSession>[0]) =>
      reviewSessionService.updateSession(data),
    meta: {
      errorMessage: "Failed to save review progress",
      invalidates: [queryKeys.reviewSession],
    },
  });
}

export function useDeleteReviewSession() {
  return useMutation({
    mutationFn: () => reviewSessionService.deleteSession(),
    meta: { errorMessage: "Failed to discard review", invalidates: [queryKeys.reviewSession] },
  });
}

// ─── Step data hooks ───────────────────────────────────────────────────────────

export function useReviewIncome() {
  return useQuery({
    queryKey: queryKeys.waterfall.reviewList("income"),
    queryFn: waterfallService.listIncome,
  });
}

export function useReviewCommitted() {
  return useQuery({
    queryKey: queryKeys.waterfall.reviewList("committed"),
    queryFn: waterfallService.listCommitted,
  });
}

export function useReviewYearly() {
  return useQuery({
    queryKey: queryKeys.waterfall.reviewList("yearly"),
    queryFn: waterfallService.listYearly,
  });
}

export function useReviewDiscretionary() {
  return useQuery({
    queryKey: queryKeys.waterfall.reviewList("discretionary"),
    queryFn: waterfallService.listDiscretionary,
  });
}

export function useReviewSavings() {
  return useQuery({
    queryKey: queryKeys.waterfall.reviewList("savings"),
    queryFn: waterfallService.listSavings,
  });
}
