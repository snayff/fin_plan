/**
 * Test database lifecycle helpers for journey tests.
 *
 * SECURITY: All destructive operations are guarded by NODE_ENV === "test".
 * These functions must NEVER be imported or used outside of test files.
 */

import { prisma } from "../../config/database";
import { hashPassword } from "../../utils/password";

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
  "devices",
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

// ─── User Seeding ───────────────────────────────────────────────────────────

/**
 * Creates a real user with a properly hashed password.
 * Intended for journey tests that authenticate via the real login endpoint.
 */
export async function seedUser(
  email: string,
  password: string
): Promise<{ userId: string; email: string }> {
  assertTestEnvironment();

  const passwordHash = await hashPassword(password);

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      name: email.split("@")[0] ?? "Test User",
    },
  });

  return { userId: user.id, email: user.email };
}
