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
  // Planner — gifts
  "GiftAllocation",
  "GiftEvent",
  "GiftPerson",
  "GiftPlannerSettings",
  "GiftRolloverDismissal",
  // Planner — purchases & budgets
  "PurchaseItem",
  "PlannerYearBudget",
  // Waterfall items & history
  "item_amount_periods",
  "WaterfallHistory",
  "DiscretionaryItem",
  "CommittedItem",
  "IncomeSource",
  "Subcategory",
  // Assets & accounts
  "AccountBalance",
  "AssetBalance",
  "Account",
  "Asset",
  // Snapshots & sessions
  "Snapshot",
  "import_backups",
  "ReviewSession",
  // Household structure
  "HouseholdSettings",
  "household_invites",
  "members",
  // Core entities (must come last due to FK references)
  "households",
  "users",
] as const;

/**
 * Empties all application tables, resetting the database to a clean state.
 *
 * DELETE rather than TRUNCATE: TRUNCATE swaps every table's files, which costs
 * around half a second per call on a small test database, while deleting a
 * test's handful of rows takes milliseconds. Foreign-key triggers are switched
 * off for the transaction (`session_replication_role = replica`, which needs a
 * superuser, as the Docker and CI test databases are), so the order does not
 * matter. Without that privilege it falls back to TRUNCATE ... CASCADE.
 */
export async function truncateAllTables(): Promise<void> {
  assertTestEnvironment();

  const tables = ALL_TABLES.map((t) => `"${t}"`);
  try {
    await prisma.$transaction([
      prisma.$executeRawUnsafe("SET LOCAL session_replication_role = replica"),
      ...tables.map((t) => prisma.$executeRawUnsafe(`DELETE FROM ${t}`)),
    ]);
  } catch {
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables.join(", ")} CASCADE`);
  }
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
