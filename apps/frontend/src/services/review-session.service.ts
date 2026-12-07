import type { ReviewSessionResponse, UpdateReviewSessionInput } from "@finplan/shared";
import { apiClient } from "@/lib/api";

export type ReviewSession = ReviewSessionResponse;

export const reviewSessionService = {
  getSession: () => apiClient.get<ReviewSession | null>("/api/review-session"),
  createSession: () => apiClient.post<ReviewSession>("/api/review-session", {}),
  updateSession: (data: UpdateReviewSessionInput) =>
    apiClient.patch<ReviewSession>("/api/review-session", data),
  deleteSession: () => apiClient.delete<void>("/api/review-session"),
};
