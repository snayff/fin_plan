import { z } from "zod";
import { idSchema } from "./common.schemas";

// ─── Route params ───────────────────────────────────────────────────────────

/** `/cashflow/linkable-accounts/:accountId`. */
export const cashflowAccountIdParamSchema = z.object({ accountId: idSchema });

// ─── Query schemas ──────────────────────────────────────────────────────────

export const cashflowProjectionQuerySchema = z.object({
  startYear: z.coerce.number().int().min(2000).max(2100).optional(),
  startMonth: z.coerce.number().int().min(1).max(12).optional(),
  monthCount: z.coerce.number().int().min(1).max(24).default(12),
});

export type CashflowProjectionQuery = z.infer<typeof cashflowProjectionQuerySchema>;

export const cashflowMonthDetailQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
});

// ─── Mutation schemas ───────────────────────────────────────────────────────

export const updateLinkedAccountSchema = z.object({
  isCashflowLinked: z.boolean(),
});
export const bulkUpdateLinkedAccountsSchema = z.object({
  updates: z
    .array(
      z.object({
        accountId: idSchema,
        isCashflowLinked: z.boolean(),
      })
    )
    .min(1)
    .max(50),
});
export type BulkUpdateLinkedAccountsInput = z.infer<typeof bulkUpdateLinkedAccountsSchema>;

// ─── Shortfall ──────────────────────────────────────────────────────────────

export const cashflowShortfallQuerySchema = z.object({
  windowDays: z.coerce.number().int().min(1).max(90).default(30),
});

export type CashflowShortfallQuery = z.infer<typeof cashflowShortfallQuerySchema>;
