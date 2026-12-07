/**
 * Shared validation schemas and types
 */

// Common bounded input primitives
export {
  MONEY_MAX,
  SORT_ORDER_MAX,
  YEAR_MIN,
  YEAR_MAX,
  NAME_MAX,
  SUBCATEGORY_NAME_MAX,
  NOTES_MAX,
  EMAIL_MAX,
  PASSWORD_MAX,
  ID_MAX,
  positiveMoneySchema,
  nonNegativeMoneySchema,
  signedMoneySchema,
  percentageSchema,
  signedPercentageSchema,
  sortOrderSchema,
  yearSchema,
  nameSchema,
  notesSchema,
  idSchema,
  idParamSchema,
  yearStringSchema,
  yearParamSchema,
  yearQuerySchema,
  emailSchema,
  type IdParam,
  type YearParam,
  type YearQuery,
} from "./common.schemas";

// Household schemas and types
export {
  HouseholdRoleEnum,
  AssignableRoleEnum,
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
  type CreateHouseholdInput,
  type RenameHouseholdInput,
  type CreateHouseholdInviteInput,
  type AcceptInviteInput,
  type UpdateMemberRoleInput,
  type CreateMemberInput,
  type UpdateMemberInput,
  type DeleteMemberInput,
} from "./household.schemas";

// Waterfall schemas and types
export {
  IncomeFrequencyEnum,
  IncomeTypeEnum,
  INCOME_TYPE_LABELS,
  WaterfallItemTypeEnum,
  createIncomeSourceSchema,
  updateIncomeSourceSchema,
  createCommittedBillSchema,
  updateCommittedBillSchema,
  createYearlyBillSchema,
  updateYearlyBillSchema,
  createDiscretionaryCategorySchema,
  updateDiscretionaryCategorySchema,
  createSavingsAllocationSchema,
  updateSavingsAllocationSchema,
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
  type CreateCommittedBillInput,
  type UpdateCommittedBillInput,
  type CreateYearlyBillInput,
  type UpdateYearlyBillInput,
  type CreateDiscretionaryCategoryInput,
  type UpdateDiscretionaryCategoryInput,
  type CreateSavingsAllocationInput,
  type UpdateSavingsAllocationInput,
  type ConfirmBatchInput,
  type DeleteAllWaterfallInput,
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
  type YearlyBillRow,
  type DiscretionaryCategoryRow,
  type SavingsAllocationRow,
  type CashflowMonth,
  ItemLifecycleStateEnum,
  type ItemLifecycleState,
  PeriodItemTypeEnum,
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
  type SubcategoryEntry,
  type SubcategoryReassignment,
  type ResetSubcategoriesInput,
  type CreateSubcategoryInput,
} from "./waterfall.schemas";

// Settings schemas and types
export {
  SETTINGS_DEFAULTS,
  stalenessThresholdsSchema,
  updateSettingsSchema,
  GROWTH_RATE_FIELDS,
  touchesGrowthRates,
  type StalenessThresholds,
  type UpdateSettingsInput,
} from "./settings.schemas";

// Snapshot schemas and types
export {
  createSnapshotSchema,
  renameSnapshotSchema,
  FinancialSummarySchema,
  SparklinePointSchema,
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
  NEW_PASSWORD_MIN,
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
  type ForgotPasswordInput,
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
  importResultSchema,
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
  NetWorthPointSchema,
  SurplusPointSchema,
  AccountBalancePointSchema,
  RetirementPointSchema,
  RetirementMemberProjectionSchema,
  ForecastProjectionSchema,
  MonthlyContributionsByScopeSchema,
  type ForecastHorizon,
  type ForecastQuery,
  type NetWorthPoint,
  type SurplusPoint,
  type AccountBalancePoint,
  type RetirementPoint,
  type RetirementMemberProjection,
  type ForecastProjection,
  type MonthlyContributionsByScope,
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
