import { z } from "zod";
import {
  IncomeTypeEnum,
  PeriodItemTypeEnum,
  FrequencyEnum,
  WaterfallTierEnum,
} from "./waterfall.schemas";
import { HouseholdRoleEnum } from "./household.schemas";
import { accountTypeSchema, assetTypeSchema } from "./assets.schemas";
import { GiftAllocationStatusEnum, GiftDateTypeEnum, GiftPlannerModeEnum } from "./gifts.schemas";
import { MONEY_MAX, boundedDate } from "./common.schemas";

// Version history (bump when an export written now would not parse as before):
//   2 — gifts section in its matrix form.
//   3 — one frequency vocabulary: income `frequency` says "yearly", as committed
//       and discretionary `spendType` always did (version 2 said "annual").
// Older files still import: `householdImportSchema` upgrades them first.
const CURRENT_SCHEMA_VERSION = 3;

// Import files are user input. Bounds are deliberately more generous than the
// live create/update schemas so older exports remain importable, but still
// reject non-finite numbers and oversized strings.
const importName = z.string().max(200);
const importNotes = z.string().max(2000);
const importMoney = z.number().finite().min(-MONEY_MAX).max(MONEY_MAX);
const importYear = z.number().int().min(1900).max(2200);
const importSortOrder = z.number().int().min(-1_000_000).max(1_000_000);

const exportMemberSchema = z.object({
  name: importName,
  role: HouseholdRoleEnum,
  dateOfBirth: z.string().datetime().nullable().optional(),
  retirementYear: importYear.nullable().optional(),
});

const exportSubcategorySchema = z.object({
  tier: WaterfallTierEnum,
  name: importName,
  sortOrder: importSortOrder,
  isLocked: z.boolean(),
  isDefault: z.boolean(),
  items: z.array(importName).optional(),
});

const exportIncomeSourceSchema = z.object({
  subcategoryName: importName,
  name: importName,
  frequency: FrequencyEnum,
  incomeType: IncomeTypeEnum,
  dueDate: boundedDate,
  ownerName: importName.nullable().optional(),
  sortOrder: importSortOrder,
  lastReviewedAt: z.string().datetime(),
  notes: importNotes.nullable().optional(),
  periods: z.array(
    z.object({
      startDate: z.string().max(40),
      endDate: z.string().max(40).nullable().optional(),
      amount: importMoney,
      dueDate: z.string().max(40).nullable().optional(),
    })
  ),
});

const exportCommittedItemSchema = z.object({
  subcategoryName: importName,
  name: importName,
  spendType: FrequencyEnum,
  notes: importNotes.nullable().optional(),
  ownerName: importName.nullable().optional(),
  dueDate: boundedDate,
  sortOrder: importSortOrder,
  lastReviewedAt: z.string().datetime(),
  periods: z.array(
    z.object({
      startDate: z.string().max(40),
      endDate: z.string().max(40).nullable().optional(),
      amount: importMoney,
      dueDate: z.string().max(40).nullable().optional(),
    })
  ),
});

const exportDiscretionaryItemSchema = z.object({
  subcategoryName: importName,
  name: importName,
  spendType: FrequencyEnum,
  notes: importNotes.nullable().optional(),
  ownerName: importName.nullable().optional(),
  dueDate: boundedDate.nullable(),
  sortOrder: importSortOrder,
  lastReviewedAt: z.string().datetime(),
  periods: z.array(
    z.object({
      startDate: z.string().max(40),
      endDate: z.string().max(40).nullable().optional(),
      amount: importMoney,
      dueDate: z.string().max(40).nullable().optional(),
    })
  ),
});

const exportItemAmountPeriodSchema = z.object({
  itemType: PeriodItemTypeEnum,
  itemName: importName,
  startDate: z.string().max(40),
  endDate: z.string().max(40).nullable().optional(),
  amount: importMoney,
  dueDate: z.string().max(40).nullable().optional(),
});

const exportAssetSchema = z.object({
  name: importName,
  type: assetTypeSchema,
  ownerName: importName.nullable().optional(),
  growthRatePct: z.number().finite().min(-100).max(100).nullable().optional(),
  lastReviewedAt: z.string().datetime().nullable().optional(),
  balances: z.array(
    z.object({
      value: importMoney,
      date: z.string().max(40),
      note: importNotes.nullable().optional(),
    })
  ),
});

const exportAccountSchema = z.object({
  name: importName,
  type: accountTypeSchema,
  ownerName: importName.nullable().optional(),
  growthRatePct: z.number().finite().min(-100).max(100).nullable().optional(),
  isCashflowLinked: z.boolean().default(false),
  isISA: z.boolean().optional().default(false),
  isaYearContribution: importMoney.nullable().optional(),
  lastReviewedAt: z.string().datetime().nullable().optional(),
  balances: z.array(
    z.object({
      value: importMoney,
      date: z.string().max(40),
      note: importNotes.nullable().optional(),
    })
  ),
});

// A year's gift budget. Not strict: exports from before the purchases planner
// was removed also carry `purchaseBudget`, which is stripped and ignored, and a
// top-level `purchaseItems` list, which is stripped the same way.
const exportPlannerYearBudgetSchema = z.object({
  year: importYear,
  giftBudget: importMoney,
});

const exportGiftPersonSchemaV2 = z.object({
  name: importName,
  notes: importNotes.nullable().optional(),
  sortOrder: importSortOrder,
  isHouseholdMember: z.boolean(),
});

const exportGiftEventSchemaV2 = z.object({
  name: importName,
  dateType: GiftDateTypeEnum,
  dateMonth: z.number().int().min(1).max(12).nullable().optional(),
  dateDay: z.number().int().min(1).max(31).nullable().optional(),
  isLocked: z.boolean(),
  sortOrder: importSortOrder,
});

const exportGiftAllocationSchemaV2 = z.object({
  personName: importName,
  eventName: importName,
  year: importYear,
  planned: importMoney,
  spent: importMoney.nullable().optional(),
  status: GiftAllocationStatusEnum,
  notes: importNotes.nullable().optional(),
  dateMonth: z.number().int().min(1).max(12).nullable().optional(),
  dateDay: z.number().int().min(1).max(31).nullable().optional(),
});

const exportGiftPlannerSettingsSchemaV2 = z.object({
  mode: GiftPlannerModeEnum,
  syncedDiscretionaryItemId: z.string().max(64).nullable(),
});

const exportGiftsSectionSchema = z.object({
  settings: exportGiftPlannerSettingsSchemaV2,
  people: z.array(exportGiftPersonSchemaV2),
  events: z.array(exportGiftEventSchemaV2),
  allocations: z.array(exportGiftAllocationSchemaV2),
});

const stalenessThresholdsSchema = z.object({
  income_source: z.number().int().nonnegative().max(36500),
  committed_item: z.number().int().nonnegative().max(36500),
  discretionary_item: z.number().int().nonnegative().max(36500),
  asset_item: z.number().int().nonnegative().max(36500),
  account_item: z.number().int().nonnegative().max(36500),
});

// Not strict: unknown keys are stripped, so exports that still carry the
// retired isaYearStartMonth / isaYearStartDay settings import unchanged.
const exportSettingsSchema = z.object({
  surplusBenchmarkPct: z.number().finite().min(0).max(100).optional(),
  isaAnnualLimit: importMoney.optional(),
  stalenessThresholds: stalenessThresholdsSchema.optional(),
  currentRatePct: z.number().finite().min(0).max(100).optional(),
  savingsRatePct: z.number().finite().min(0).max(100).optional(),
  investmentRatePct: z.number().finite().min(0).max(100).optional(),
  pensionRatePct: z.number().finite().min(0).max(100).optional(),
  inflationRatePct: z.number().finite().min(0).max(100).optional(),
  showPence: z.boolean().optional(),
});

// Not strict: exports from before the item-history table was retired carry a
// `waterfallHistory` section, which is stripped and ignored (amount history now
// comes from itemAmountPeriods).
export const householdExportSchema = z.object({
  schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
  exportedAt: z.string().datetime(),
  household: z.object({ name: importName }),
  settings: exportSettingsSchema,
  members: z.array(exportMemberSchema),
  subcategories: z.array(exportSubcategorySchema),
  incomeSources: z.array(exportIncomeSourceSchema),
  committedItems: z.array(exportCommittedItemSchema),
  discretionaryItems: z.array(exportDiscretionaryItemSchema),
  itemAmountPeriods: z.array(exportItemAmountPeriodSchema),
  assets: z.array(exportAssetSchema),
  accounts: z.array(exportAccountSchema),
  plannerYearBudgets: z.array(exportPlannerYearBudgetSchema),
  gifts: exportGiftsSectionSchema,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Brings a version 2 export up to version 3 by renaming each income source's
 * "annual" frequency to "yearly". Any other input is returned unchanged for
 * the schema to judge, so a file that is not a version 2 envelope fails or
 * passes exactly as it would without this step.
 */
function upgradeFromVersion2(data: unknown): unknown {
  if (!isRecord(data) || data.schemaVersion !== 2) return data;
  const { incomeSources } = data;
  return {
    ...data,
    schemaVersion: 3,
    incomeSources: Array.isArray(incomeSources)
      ? incomeSources.map((source) =>
          isRecord(source) && source.frequency === "annual"
            ? { ...source, frequency: "yearly" }
            : source
        )
      : incomeSources,
  };
}

/**
 * What an import accepts: a current export, or one from an older version that
 * is still supported (version 2), upgraded to the current shape before it is
 * validated. New exports are written, and checked, with `householdExportSchema`.
 */
export const householdImportSchema = z.preprocess(upgradeFromVersion2, householdExportSchema);

export const importOptionsSchema = z.object({
  mode: z.enum(["overwrite", "create_new"]),
});

export const importResultSchema = z.object({ householdId: z.string() });

export const CURRENT_EXPORT_SCHEMA_VERSION = CURRENT_SCHEMA_VERSION;

export type HouseholdExport = z.infer<typeof householdExportSchema>;
export type ImportOptions = z.infer<typeof importOptionsSchema>;
export type ImportResult = z.infer<typeof importResultSchema>;
