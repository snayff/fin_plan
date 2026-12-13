import { z } from "zod";
import {
  idSchema,
  nameSchema,
  nonNegativeMoneySchema,
  notesSchema,
  positiveMoneySchema,
} from "./common.schemas";

// List query (shared by the assets and accounts list-by-type routes).
// `disposed` is the only boolean query param in the route layer; parse it via
// Zod so the coercion is explicit and consistent. Only "true"/"false" are
// accepted (anything else 400s); absence preserves the default of excluding
// disposed items.
export const listDisposedQuerySchema = z.object({
  disposed: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export const assetTypeSchema = z.enum(["Property", "Vehicle", "Other"]);
export const accountTypeSchema = z.enum([
  "Current",
  "Savings",
  "Pension",
  "StocksAndShares",
  "Other",
]);

/** `/assets/assets/:type` route param. */
export const assetTypeParamSchema = z.object({ type: assetTypeSchema });
/** `/assets/accounts/:type` route param. */
export const accountTypeParamSchema = z.object({ type: accountTypeSchema });

// ─── Disposal helpers ────────────────────────────────────────────────────────
// `disposedAt` closes the item (it moves to history but keeps its balance history).
// `disposalAccountId` is optional: when set, proceeds are transferred to that account;
// when null the item is simply closed. An account without a date is invalid.
// undefined = field not in the patch (no change); null = explicit clear.
const isoDateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

const disposalPair = {
  disposedAt: isoDateString.nullable().optional(),
  disposalAccountId: idSchema.nullable().optional(),
};

type DisposalShape = { disposedAt?: string | null; disposalAccountId?: string | null };

function disposalRefine(data: DisposalShape): boolean {
  // A proceeds account only makes sense alongside a disposal date.
  if (data.disposalAccountId == null) return true;
  return data.disposedAt != null;
}

const disposalRefineMessage: { message: string; path: (string | number)[] } = {
  message: "disposalAccountId requires disposedAt",
  path: ["disposedAt"],
};

// Asset CRUD
// Update schemas are derived from the create fields: every field optional, and
// without the type (fixed at creation) or the opening balance (`initialValue*`).
const CREATE_ONLY = { type: true, initialValue: true, initialValueDate: true } as const;

const assetFields = z.object({
  name: nameSchema,
  type: assetTypeSchema,
  memberId: idSchema.nullable().optional(),
  growthRatePct: z.number().min(-100).max(100).nullable().optional(),
  initialValue: positiveMoneySchema.optional(),
  initialValueDate: isoDateString.optional(),
  ...disposalPair,
});

export const createAssetSchema = assetFields.refine(disposalRefine, disposalRefineMessage);

export const updateAssetSchema = assetFields
  .omit(CREATE_ONLY)
  .partial()
  .refine(disposalRefine, disposalRefineMessage);

// Zero is allowed: a sold/closed holding is recorded as a £0 balance.
export const recordAssetBalanceSchema = z.object({
  value: nonNegativeMoneySchema,
  date: isoDateString,
  note: notesSchema.nullable().optional(),
});

// ISA helpers
type IsaShape = {
  isISA?: boolean;
  memberId?: string | null;
  type?: z.infer<typeof accountTypeSchema>;
};

function isaRefine(data: IsaShape): boolean {
  if (data.isISA !== true) return true;
  if (data.memberId == null) return false;
  // type may be absent on update payloads; if present it must be Savings
  if (data.type !== undefined && data.type !== "Savings") return false;
  return true;
}

const isaRefineMessage: { message: string; path: (string | number)[] } = {
  message: "ISA accounts must be Savings type and have a memberId assigned",
  path: ["isISA"],
};

// Pension helpers
// A pension is inherently individual, so a Pension-type account must belong to
// exactly one member. Only meaningful where `type` is present in the payload
// (create); update payloads omit `type`, so the account form enforces the rule
// on edit. Existing memberless pensions are untouched (no migration).
type PensionShape = {
  type?: z.infer<typeof accountTypeSchema>;
  memberId?: string | null;
};

function pensionRefine(data: PensionShape): boolean {
  if (data.type !== "Pension") return true;
  return data.memberId != null;
}

const pensionRefineMessage: { message: string; path: (string | number)[] } = {
  message: "Pension accounts must be assigned to a member",
  path: ["memberId"],
};

// Account CRUD
const accountFields = z.object({
  name: nameSchema,
  type: accountTypeSchema,
  memberId: idSchema.nullable().optional(),
  growthRatePct: z.number().min(0).max(100).nullable().optional(),
  monthlyContributionLimit: nonNegativeMoneySchema.nullable().optional(),
  isCashflowLinked: z.boolean().optional(),
  initialValue: positiveMoneySchema.optional(),
  initialValueDate: isoDateString.optional(),
  isISA: z.boolean().optional(),
  isaYearContribution: nonNegativeMoneySchema.nullable().optional(),
  ...disposalPair,
});

export const createAccountSchema = accountFields
  .refine(disposalRefine, disposalRefineMessage)
  .refine(isaRefine, isaRefineMessage)
  .refine(pensionRefine, pensionRefineMessage);

export const updateAccountSchema = accountFields
  .omit(CREATE_ONLY)
  .partial()
  .refine(disposalRefine, disposalRefineMessage)
  .refine(isaRefine, isaRefineMessage);

export const recordAccountBalanceSchema = z.object({
  value: nonNegativeMoneySchema,
  date: isoDateString,
  note: notesSchema.nullable().optional(),
});

// Closing an account: records £0 at `date`, optionally moving the closing balance
// into another account in the same step. Assets close via updateAssetSchema
// (disposedAt) once their balance is £0.
export const closeAccountSchema = z.object({
  date: isoDateString,
  transferToAccountId: idSchema.nullable().optional(),
});

// Editing / removing an individual valuation entry (asset or account balance).
export const updateBalanceEntrySchema = z
  .object({
    value: nonNegativeMoneySchema.optional(),
    date: isoDateString.optional(),
    note: notesSchema.nullable().optional(),
  })
  .refine((d) => d.value !== undefined || d.date !== undefined || d.note !== undefined, {
    message: "Provide at least one field to update",
  });

export const balanceEntryParamSchema = z.object({ id: idSchema, balanceId: idSchema });

export type AssetType = z.infer<typeof assetTypeSchema>;
export type AccountType = z.infer<typeof accountTypeSchema>;
export type CreateAssetInput = z.infer<typeof createAssetSchema>;
export type UpdateAssetInput = z.infer<typeof updateAssetSchema>;
export type RecordAssetBalanceInput = z.infer<typeof recordAssetBalanceSchema>;
export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
export type RecordAccountBalanceInput = z.infer<typeof recordAccountBalanceSchema>;
export type CloseAccountInput = z.infer<typeof closeAccountSchema>;
export type UpdateBalanceEntryInput = z.infer<typeof updateBalanceEntrySchema>;
