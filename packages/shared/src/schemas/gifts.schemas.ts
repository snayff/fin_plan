import { z } from "zod";
import {
  idSchema,
  nameSchema,
  nonNegativeMoneySchema,
  notesSchema,
  sortOrderSchema,
  yearSchema,
  yearQuerySchema,
  yearStringSchema,
  patchOf,
} from "./common.schemas";

// ─── Enums ────────────────────────────────────────────────────────────────────

// ─── Route params and queries ────────────────────────────────────────────────

/**
 * `/gifts/config/people` query: one of the three known audiences, plus the
 * optional year (current year when absent).
 */
export const giftConfigPeopleQuerySchema = yearQuerySchema.extend({
  filter: z.enum(["all", "household", "non-household"]).optional(),
});

/** `/gifts/allocations/:personId/:eventId/:year`. */
export const giftAllocationParamsSchema = z.object({
  personId: idSchema,
  eventId: idSchema,
  year: yearStringSchema,
});
export const GiftDateTypeEnum = z.enum(["shared", "personal"]);
export type GiftDateType = z.infer<typeof GiftDateTypeEnum>;

export const GiftAllocationStatusEnum = z.enum(["planned", "bought", "skipped"]);

export const GiftPlannerModeEnum = z.enum(["synced", "independent"]);
export type GiftPlannerMode = z.infer<typeof GiftPlannerModeEnum>;

// ─── Person ──────────────────────────────────────────────────────────────────

export const createGiftPersonSchema = z.object({
  name: nameSchema,
  notes: notesSchema.nullable().optional(),
  sortOrder: sortOrderSchema.optional(),
});

export const updateGiftPersonSchema = patchOf(createGiftPersonSchema);

export type CreateGiftPersonInput = z.infer<typeof createGiftPersonSchema>;
export type UpdateGiftPersonInput = z.infer<typeof updateGiftPersonSchema>;

// ─── Event ───────────────────────────────────────────────────────────────────

const dateMonthSchema = z.number().int().min(1).max(12);
const dateDaySchema = z.number().int().min(1).max(31);

const giftEventFields = z.object({
  name: nameSchema,
  dateType: GiftDateTypeEnum,
  dateMonth: dateMonthSchema.optional(),
  dateDay: dateDaySchema.optional(),
  sortOrder: sortOrderSchema.optional(),
});

export const createGiftEventSchema = giftEventFields.superRefine((val, ctx) => {
  if (val.dateType === "shared") {
    if (val.dateMonth === undefined || val.dateDay === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Shared-date events require dateMonth and dateDay",
      });
    }
  } else {
    if (val.dateMonth !== undefined || val.dateDay !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Personal-date events must not specify dateMonth/dateDay on the event",
      });
    }
  }
});

/** The date type is fixed at creation; an update may clear the event's own date. */
export const updateGiftEventSchema = patchOf(giftEventFields.omit({ dateType: true })).extend({
  dateMonth: dateMonthSchema.nullable().optional(),
  dateDay: dateDaySchema.nullable().optional(),
});

export type CreateGiftEventInput = z.infer<typeof createGiftEventSchema>;
export type UpdateGiftEventInput = z.infer<typeof updateGiftEventSchema>;

// ─── Allocation ──────────────────────────────────────────────────────────────

export const upsertGiftAllocationSchema = z.object({
  planned: nonNegativeMoneySchema.optional(),
  spent: nonNegativeMoneySchema.nullable().optional(),
  status: GiftAllocationStatusEnum.optional(),
  notes: notesSchema.nullable().optional(),
  dateMonth: dateMonthSchema.nullable().optional(),
  dateDay: dateDaySchema.nullable().optional(),
});

export type UpsertGiftAllocationInput = z.infer<typeof upsertGiftAllocationSchema>;

export const bulkUpsertCellSchema = z.object({
  personId: idSchema,
  eventId: idSchema,
  year: yearSchema,
  planned: nonNegativeMoneySchema,
});

export const bulkUpsertAllocationsSchema = z.object({
  cells: z.array(bulkUpsertCellSchema).max(500),
});

export type BulkUpsertAllocationsInput = z.infer<typeof bulkUpsertAllocationsSchema>;

// ─── Budget + mode ───────────────────────────────────────────────────────────

export const setGiftBudgetSchema = z.object({
  annualBudget: nonNegativeMoneySchema,
});
export type SetGiftBudgetInput = z.infer<typeof setGiftBudgetSchema>;

export const setGiftPlannerModeSchema = z.object({
  mode: GiftPlannerModeEnum,
});
export type SetGiftPlannerModeInput = z.infer<typeof setGiftPlannerModeSchema>;
