/**
 * Test database lifecycle helpers for journey tests.
 *
 * SECURITY: All destructive operations are guarded by NODE_ENV === "test".
 * These functions must NEVER be imported or used outside of test files.
 */

import { prisma } from "../../config/database";

// ─── Environment Guard ──────────────────────────────────────────────────────

/**
 * Throws if not running in the test environment.
 * Called at the top of every destructive function.
 */
export function assertTestEnvironment(): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("Refusing to run destructive DB operation outside test environment");
  }
}

// ─── Table Truncation ───────────────────────────────────────────────────────

/**
 * All application tables in the database.
 *
 * Tables with @@map in schema use the mapped name; otherwise Prisma uses
 * the model name as-is for the Postgres table name.
 */
const ALL_TABLES = [
  // Auth & identity
  "audit_logs",
  "refresh_tokens",
  "revoked_access_tokens",
  // Gifts and gift budgets
  "GiftAllocation",
  "GiftEvent",
  "GiftPerson",
  "GiftPlannerSettings",
  "GiftRolloverDismissal",
  "PlannerYearBudget",
  // Waterfall items & amount periods
  "item_amount_periods",
  "DiscretionaryItem",
  "CommittedItem",
  "IncomeSource",
  "Subcategory",
  // Assets & accounts
  "AccountBalance",
  "AssetBalance",
  "Account",
  "Asset",
  // Snapshots
  "Snapshot",
  // Household structure
  "HouseholdSettings",
  "household_invites",
  "members",
  // Core entities (must come last due to FK references)
  "households",
  "users",
] as const;

/**
 * Truncates all application tables, resetting the database to a clean state.
 * Uses a single TRUNCATE ... CASCADE statement to handle FK ordering.
 */
export async function truncateAllTables(): Promise<void> {
  assertTestEnvironment();

  const tableList = ALL_TABLES.map((t) => `"${t}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tableList} CASCADE`);
}

// ─── Lightweight Household Factory ─────────────────────────────────────────

/**
 * Creates a minimal household record (no users/members/settings) for schema-level tests.
 * Returns the created household.
 */
export async function createTestHousehold(): Promise<{ id: string; name: string }> {
  assertTestEnvironment();

  const household = await prisma.household.create({
    data: { name: `Test Household ${Date.now()}` },
  });

  return { id: household.id, name: household.name };
}

