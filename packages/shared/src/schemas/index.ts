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
  deleteAllWaterfallSchema,
  FrequencyEnum,
  WaterfallTierEnum,
  createCommittedItemSchema,
  updateCommittedItemSchema,
  createDiscretionaryItemSchema,
  updateDiscretionaryItemSchema,
  type Frequency,
  type IncomeType,
  type CreateIncomeSourceInput,
  type UpdateIncomeSourceInput,
  type WaterfallTier,
  type CreateCommittedItemInput,
  type UpdateCommittedItemInput,
  type CreateDiscretionaryItemInput,
  type UpdateDiscretionaryItemInput,
  type ItemLifecycleState,
  periodItemParamsSchema,
  waterfallTierParamSchema,
  type PeriodItemType,
  createPeriodSchema,
  updatePeriodSchema,
  type CreatePeriodInput,
  type UpdatePeriodInput,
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

// Export/Import schemas and types
export {
  householdExportSchema,
  householdImportSchema,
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

// Response schemas and types: the wire shape of every API response
export * from "./responses";

// The API contract: every route mapped to its response schema
export * from "./api-contract";
