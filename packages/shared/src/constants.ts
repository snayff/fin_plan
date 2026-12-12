/**
 * Plain constants shared by both apps. This module must not import zod (types
 * only): a page that needs a limit or a label should not load the schema
 * library with it.
 */
import type { AccountType, AssetType } from "./schemas/assets.schemas";
import type { Frequency, IncomeType } from "./schemas/waterfall.schemas";

// ─── String limits ───────────────────────────────────────────────────────────

/** Short user-facing names (items, people, households, accounts…). */
export const NAME_MAX = 100;

/** Free-text notes / descriptions / comments. */
export const NOTES_MAX = 500;

/** RFC 5321 maximum length of an email address. */
export const EMAIL_MAX = 254;

/** Maximum accepted password length (hashing cost guard). */
export const PASSWORD_MAX = 128;

/** Maximum length for entity identifiers (cuid/uuid plus prefixes). */
export const ID_MAX = 64;

/**
 * Subcategory display name length. The narrowest waterfall column tolerates
 * roughly this many characters before truncating, so both the create and
 * batch-save paths standardise on this limit (#119).
 */
export const SUBCATEGORY_NAME_MAX = 24;

// ─── Passwords ───────────────────────────────────────────────────────────────

/** Minimum length for any newly-set password (see `newPasswordSchema`). */
export const NEW_PASSWORD_MIN = 12;

// ─── Settings ────────────────────────────────────────────────────────────────

/**
 * Defaults a household starts with; they match the database column defaults.
 * Use them as the fallback while settings load.
 */
export const SETTINGS_DEFAULTS = {
  surplusBenchmarkPct: 10,
  isaAnnualLimit: 20_000,
  stalenessThresholds: {
    income_source: 12,
    committed_item: 6,
    discretionary_item: 12,
    asset_item: 12,
    account_item: 3,
  },
} as const;

// ─── Labels ──────────────────────────────────────────────────────────────────

/** How each frequency reads in the app, for every tier. */
export const FREQUENCY_LABELS: Record<Frequency, string> = {
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
  one_off: "One-off",
};

export const INCOME_TYPE_LABELS: Record<IncomeType, string> = {
  salary: "Salary",
  dividends: "Dividends",
  freelance: "Freelance",
  rental: "Rental",
  benefits: "Benefits",
  other: "Other",
};

export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  Property: "Property",
  Vehicle: "Vehicle",
  Other: "Other",
};

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  Current: "Current",
  Savings: "Savings",
  Pension: "Pension",
  StocksAndShares: "Stocks & Shares",
  Other: "Other",
};
