import { z } from "zod";
import { ID_MAX, NAME_MAX, NOTES_MAX, SUBCATEGORY_NAME_MAX } from "../constants";

/**
 * Shared input-validation primitives.
 *
 * Every user-supplied number and string must be bounded: unbounded floats
 * (Infinity, 1e308) poison derived figures and persist into snapshots, and
 * unbounded strings allow megabyte payloads in name/notes fields.
 *
 * Use these helpers in every create/update schema rather than bare
 * `z.number()` / `z.string()`.
 */

// ─── Numeric limits ──────────────────────────────────────────────────────────

/** Generous upper bound for any money amount (£1 trillion). */
export const MONEY_MAX = 1_000_000_000_000;

/** Upper bound for integer ordering fields. */
const SORT_ORDER_MAX = 1_000_000;

/** Calendar-year bounds used across planner/cashflow inputs. */
const YEAR_MIN = 2000;
const YEAR_MAX = 2100;

/** Money amount that must be strictly greater than zero. */
export const positiveMoneySchema = z.number().finite().positive().max(MONEY_MAX);

/** Money amount that must be zero or greater. */
export const nonNegativeMoneySchema = z.number().finite().min(0).max(MONEY_MAX);

/** Integer sort-order field. */
export const sortOrderSchema = z.number().int().min(0).max(SORT_ORDER_MAX);

/** Calendar year field. */
export const yearSchema = z.number().int().min(YEAR_MIN).max(YEAR_MAX);

// ─── Date limits ─────────────────────────────────────────────────────────────

/** Lower/upper calendar-year bounds for any coerced date input. */
const DATE_YEAR_MIN = 1900;
const DATE_YEAR_MAX = 2200;

/**
 * Coerced date constrained to a sane calendar range. Bare `z.coerce.date()`
 * accepts year 99999 (and Infinity-derived dates), which poisons forecasts and
 * date arithmetic. Use this anywhere a date arrives from user input.
 */
// The input type stays `Date` (zod 4 defaults a coerced input to `unknown`),
// so `z.input` types built from these schemas keep a usable date field.
export const boundedDate = z.coerce.date<Date>().refine((d) => {
  const y = d.getUTCFullYear();
  return y >= DATE_YEAR_MIN && y <= DATE_YEAR_MAX;
}, "date out of range");

// ─── String limits ───────────────────────────────────────────────────────────

/** Required short name, trimmed. */
export const nameSchema = z.string().trim().min(1).max(NAME_MAX);

/** Subcategory display name, up to `SUBCATEGORY_NAME_MAX` characters. */
export const subcategoryNameSchema = z.string().trim().min(1).max(SUBCATEGORY_NAME_MAX);

/** Free-text notes field. */
export const notesSchema = z.string().trim().max(NOTES_MAX);

/** Entity identifier (cuid/uuid, optionally prefixed). */
export const idSchema = z.string().min(1).max(ID_MAX);

/**
 * Validated `{ id }` route param. Reuses {@link idSchema}'s bounds so single-id
 * routes can `idParamSchema.parse(req.params)` instead of an untyped
 * `req.params as { id: string }` cast — malformed ids then surface as a
 * consistent 400 via the shared error handler.
 */
export const idParamSchema = z.object({ id: idSchema });

/**
 * A calendar year as it arrives in a URL (route param or query string). Only
 * whole digit strings are accepted, so "2024abc" or "20.5" are rejected rather
 * than truncated by `parseInt`; the result is bounded by {@link yearSchema}.
 * The one year parser for every route that takes a year.
 */
export const yearStringSchema = z
  .string()
  .trim()
  .regex(/^\d{1,4}$/, "year must be a valid calendar year")
  .transform(Number)
  .pipe(yearSchema);

/** `{ year }` route param, e.g. `/budget/:year`. */
export const yearParamSchema = z.object({ year: yearStringSchema });

/**
 * Optional `?year=` query. Absent means the current calendar year, so a
 * handler always gets a number.
 */
export const yearQuerySchema = z.object({
  year: yearStringSchema.optional().transform((y) => y ?? new Date().getFullYear()),
});

// ─── Update schemas ──────────────────────────────────────────────────────────

type WithoutDefault<S> = S extends z.ZodDefault<infer Inner> ? Inner : S;

/** The shape `patchOf` produces: every field optional, create defaults removed. */
export type PatchShape<T extends z.ZodRawShape> = {
  [K in keyof T]: z.ZodOptional<WithoutDefault<T[K]>>;
};

/**
 * The update (PATCH) form of a create object schema: every field optional,
 * and no create default applied. Zod 4's `.partial()` keeps `.default()`, so a
 * patch that omits a defaulted field would reset it to the default; derive
 * update schemas with this instead.
 */
export function patchOf<T extends z.ZodRawShape>(
  schema: z.ZodObject<T>
): z.ZodObject<PatchShape<T>> {
  const withoutDefaults: Record<string, z.ZodType> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    if (field instanceof z.ZodDefault)
      withoutDefaults[key] = (field.unwrap() as z.ZodType).optional();
  }
  return schema.partial().extend(withoutDefaults) as unknown as z.ZodObject<PatchShape<T>>;
}
