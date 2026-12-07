/**
 * Shared validation schemas and types
 */

// Common bounded input primitives
export {
  MONEY_MAX,
  idSchema,
  idParamSchema,
  yearParamSchema,
  yearQuerySchema,
} from "./common.schemas";

// Household schemas and types
export {
  type HouseholdRole,
  type AssignableRole,
  createHouseholdSchema,
  renameHouseholdSchema,
  createHouseholdInviteSchema,
  acceptInviteSchema,
  updateMemberRoleSchema,
  createMemberSchema,
  updateMemberSchema,
  deleteMemberSchema,
  memberParamsSchema,
  inviteParamsSchema,
  memberRoleParamsSchema,
  inviteTokenParamsSchema,
  type AcceptInviteInput,
  type CreateMemberInput,
  type UpdateMemberInput,
} from "./household.schemas";

// Waterfall schemas and types
export {
  IncomeTypeEnum,
  createIncomeSourceSchema,
  updateIncomeSourceSchema,
  confirmBatchSchema,
  deleteAllWaterfallSchema,
  SpendTypeEnum,
  WaterfallTierEnum,
  createCommittedItemSchema,
  updateCommittedItemSchema,
  createDiscretionaryItemSchema,
  updateDiscretionaryItemSchema,
  type IncomeFrequency,
  type IncomeType,
  type WaterfallItemType,
  type CreateIncomeSourceInput,
  type UpdateIncomeSourceInput,
  type ConfirmBatchInput,
  type SpendType,
  type WaterfallTier,
  type SubcategoryRow,
  type SubcategoryTotal,
  type CreateCommittedItemInput,
  type UpdateCommittedItemInput,
  type CreateDiscretionaryItemInput,
  type UpdateDiscretionaryItemInput,
  type WaterfallSummary,
  type IncomeByType,
  type IncomeSourceRow,
  type CommittedBillRow,
  type ItemLifecycleState,
  waterfallHistoryParamsSchema,
  periodItemParamsSchema,
  waterfallTierParamSchema,
  type PeriodItemType,
  createPeriodSchema,
  updatePeriodSchema,
  type CreatePeriodInput,
  type UpdatePeriodInput,
  type PeriodRow,
  batchSaveSubcategoriesSchema,
  resetSubcategoriesSchema,
  createSubcategorySchema,
  type BatchSaveSubcategoriesInput,
  type ResetSubcategoriesInput,
} from "./waterfall.schemas";

// Settings schemas and types
export {
  stalenessThresholdsSchema,
  updateSettingsSchema,
  touchesGrowthRates,
  type StalenessThresholds,
  type UpdateSettingsInput,
} from "./settings.schemas";

// Snapshot schemas and types
export {
  createSnapshotSchema,
  renameSnapshotSchema,
  FinancialSummarySchema,
  type CreateSnapshotInput,
  type RenameSnapshotInput,
  type FinancialSummary,
  type SparklinePoint,
} from "./snapshot.schemas";

// Review session schemas and types
export {
  confirmedItemsSchema,
  updatedItemsSchema,
  updateReviewSessionSchema,
  type UpdateReviewSessionInput,
} from "./review-session.schemas";

// Assets schemas and types
export * from "./assets.schemas.js";

// Audit schemas and types
export * from "./audit.schemas";

// Auth schemas and types (password change / forgot / reset)
export {
  registerSchema,
  loginSchema,
  updateProfileSchema,
  type RegisterInput,
  type LoginInput,
  type UpdateProfileInput,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  type ChangePasswordInput,
  type ResetPasswordInput,
} from "./auth.schemas";

// Planner schemas and types
export {
  PurchasePriorityEnum,
  PurchaseStatusEnum,
  createPurchaseSchema,
  updatePurchaseSchema,
  upsertYearBudgetSchema,
  type PurchasePriority,
  type PurchaseStatus,
  type CreatePurchaseInput,
  type UpdatePurchaseInput,
  type UpsertYearBudgetInput,
} from "./planner.schemas";

// Export/Import schemas and types
export {
  householdExportSchema,
  importOptionsSchema,
  CURRENT_EXPORT_SCHEMA_VERSION,
  type HouseholdExport,
  type ImportOptions,
  type ImportResult,
} from "./export-import.schemas";

// Cashflow schemas and types
export * from "./cashflow.schemas";

// Forecast schemas and types
export {
  ForecastHorizonSchema,
  ForecastQuerySchema,
  ForecastProjectionSchema,
  type ForecastHorizon,
  type NetWorthPoint,
  type SurplusPoint,
  type AccountBalancePoint,
  type RetirementMemberProjection,
  type ForecastProjection,
} from "./forecast.schemas";

// Gifts schemas and types
export * from "./gifts.schemas";

// Search schemas and types
export * from "./search.schemas";

// Response schemas and types (contracts + security allowlists for API responses)
export {
  // Auth
  userPreferencesResponseSchema,
  userResponseSchema,
  authLoginResponseSchema,
  authMeResponseSchema,
  authRefreshResponseSchema,
  csrfTokenResponseSchema,
  type UserResponse,
  type AuthLoginResponse,
  type AuthMeResponse,
  type AuthRefreshResponse,
  type CsrfTokenResponse,
  // Household
  householdCoreResponseSchema,
  householdWithCountResponseSchema,
  householdMembershipResponseSchema,
  householdResponseSchema,
  householdListResponseSchema,
  householdDetailResponseSchema,
  type HouseholdCoreResponse,
  type HouseholdMembershipResponse,
  type HouseholdResponse,
  type HouseholdListResponse,
  type HouseholdDetailResponse,
  // Invite
  inviteCreateResponseSchema,
  inviteDetailResponseSchema,
  inviteAcceptResponseSchema,
  type InviteCreateResponse,
  type InviteDetailResponse,
  type InviteAcceptResponse,
  // Waterfall items
  incomeSourceResponseSchema,
  committedItemResponseSchema,
  discretionaryItemResponseSchema,
  type IncomeSourceResponse,
  type CommittedItemResponse,
  type DiscretionaryItemResponse,
  type PeriodResponse,
  // Generic
  successResponseSchema,
  messageResponseSchema,
  errorResponseSchema,
  type SuccessResponse,
  type MessageResponse,
  type ErrorResponse,
  // Assets / Accounts
  assetItemResponseSchema,
  linkedContributionItemResponseSchema,
  accountItemResponseSchema,
  assetsSummaryResponseSchema,
  type BalanceEntryResponse,
  type AssetItem,
  type LinkedContributionItem,
  type AccountItem,
  type AssetsSummary,
  // Planner
  purchaseItemResponseSchema,
  yearBudgetResponseSchema,
  type PurchaseItemResponse,
  type YearBudgetResponse,
  // Waterfall history
  waterfallHistoryResponseSchema,
  type WaterfallHistoryResponse,
  // Settings
  stalenessThresholdsResponseSchema,
  householdSettingsResponseSchema,
  type HouseholdSettingsResponse,
  // Snapshots
  snapshotListItemResponseSchema,
  snapshotDetailResponseSchema,
  type SnapshotListItemResponse,
  type SnapshotDetailResponse,
  // Gift config
  giftPersonResponseSchema,
  giftEventResponseSchema,
  giftConfigPersonResponseSchema,
  giftAllocationResponseSchema,
  giftBudgetSetResponseSchema,
  type GiftPersonResponse,
  type GiftEventResponse,
  type GiftConfigPersonResponse,
  type GiftAllocationResponse,
  type GiftBudgetSetResponse,
} from "./responses";
