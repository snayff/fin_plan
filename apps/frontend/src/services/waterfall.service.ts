import { apiClient } from "@/lib/api";
import type {
  WaterfallSummary,
  SubcategoryRow,
  CreateIncomeSourceInput,
  UpdateIncomeSourceInput,
  CreateCommittedItemInput,
  UpdateCommittedItemInput,
  CreateDiscretionaryItemInput,
  UpdateDiscretionaryItemInput,
  FinancialSummary,
  PeriodRow,
  CreatePeriodInput,
  UpdatePeriodInput,
  BatchSaveSubcategoriesInput,
  ResetSubcategoriesInput,
  DiscretionaryItemResponse,
  IncomeSourceResponse,
  CommittedItemResponse,
  WaterfallTier,
} from "@finplan/shared";

export const waterfallService = {
  getSummary: () => apiClient.get<WaterfallSummary>("/api/waterfall"),

  // Income
  listIncome: () => apiClient.get<IncomeSourceResponse[]>("/api/waterfall/income"),
  createIncome: (data: CreateIncomeSourceInput) =>
    apiClient.post<IncomeSourceResponse>("/api/waterfall/income", data),
  updateIncome: (id: string, data: UpdateIncomeSourceInput) =>
    apiClient.patch<IncomeSourceResponse>(`/api/waterfall/income/${id}`, data),
  deleteIncome: (id: string) => apiClient.delete<void>(`/api/waterfall/income/${id}`),
  confirmIncome: (id: string) =>
    apiClient.post<IncomeSourceResponse>(`/api/waterfall/income/${id}/confirm`),

  // Committed bills
  listCommitted: () => apiClient.get<CommittedItemResponse[]>("/api/waterfall/committed"),
  createCommitted: (data: CreateCommittedItemInput) =>
    apiClient.post<CommittedItemResponse>("/api/waterfall/committed", data),
  updateCommitted: (id: string, data: UpdateCommittedItemInput) =>
    apiClient.patch<CommittedItemResponse>(`/api/waterfall/committed/${id}`, data),
  deleteCommitted: (id: string) => apiClient.delete<void>(`/api/waterfall/committed/${id}`),
  confirmCommitted: (id: string) =>
    apiClient.post<CommittedItemResponse>(`/api/waterfall/committed/${id}/confirm`),

  // Discretionary
  listDiscretionary: () =>
    apiClient.get<DiscretionaryItemResponse[]>("/api/waterfall/discretionary"),
  createDiscretionary: (data: CreateDiscretionaryItemInput) =>
    apiClient.post<DiscretionaryItemResponse>("/api/waterfall/discretionary", data),
  updateDiscretionary: (id: string, data: UpdateDiscretionaryItemInput) =>
    apiClient.patch<DiscretionaryItemResponse>(`/api/waterfall/discretionary/${id}`, data),
  deleteDiscretionary: (id: string) => apiClient.delete<void>(`/api/waterfall/discretionary/${id}`),
  confirmDiscretionary: (id: string) =>
    apiClient.post<DiscretionaryItemResponse>(`/api/waterfall/discretionary/${id}/confirm`),

  // Rebuild
  deleteAll: () => apiClient.delete<void>("/api/waterfall/all", { confirm: true }),

  // Subcategories
  getSubcategories: (tier: WaterfallTier) =>
    apiClient.get<SubcategoryRow[]>(`/api/waterfall/subcategories/${tier}`),

  // Subcategory mutations
  getSubcategoryCounts: (tier: WaterfallTier) =>
    apiClient.get<Record<string, number>>(`/api/waterfall/subcategories/${tier}/counts`),

  createSubcategory: (tier: WaterfallTier, name: string) =>
    apiClient.post<SubcategoryRow>(`/api/waterfall/subcategories/${tier}`, { name }),

  saveSubcategories: (tier: WaterfallTier, data: BatchSaveSubcategoriesInput) =>
    apiClient.put<SubcategoryRow[]>(`/api/waterfall/subcategories/${tier}`, data),

  resetSubcategories: (data: ResetSubcategoriesInput) =>
    apiClient.post<void>("/api/waterfall/subcategories/reset", data),

  getFinancialSummary: () => apiClient.get<FinancialSummary>("/api/waterfall/financial-summary"),

  // Periods
  listPeriods: (itemType: string, itemId: string) =>
    apiClient.get<PeriodRow[]>(`/api/waterfall/periods/${itemType}/${itemId}`),
  createPeriod: (data: CreatePeriodInput) =>
    apiClient.post<PeriodRow>("/api/waterfall/periods", data),
  updatePeriod: (id: string, data: UpdatePeriodInput) =>
    apiClient.patch<PeriodRow>(`/api/waterfall/periods/${id}`, data),
  // Deleting an item's last period deletes the item too; either way 204.
  deletePeriod: (id: string) => apiClient.delete<void>(`/api/waterfall/periods/${id}`),
};
