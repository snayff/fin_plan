import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { Client } from "pg";

// Runs the feature-cleanup migration against data in the shape it had before:
// a scratch schema is built from every earlier migration, seeded with old
// rows, then migrated (twice, to show the migration is safe to re-run). A
// second scratch schema holds a history row no period represents, to show the
// migration stops rather than dropping it.

const MIGRATIONS_DIR = join(import.meta.dir, "../../prisma/migrations");
const TARGET = "20261210000000_feature_cleanup";
const SCHEMA = "migration_test_feature_cleanup";
const GUARD_SCHEMA = "migration_test_feature_cleanup_guard";

function migrationSql(name: string): string {
  return readFileSync(join(MIGRATIONS_DIR, name, "migration.sql"), "utf8");
}

const earlier = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name < TARGET)
  .map((d) => d.name)
  .sort();

const client = new Client({ connectionString: process.env.DATABASE_URL });

async function rows<T>(sql: string): Promise<T[]> {
  return (await client.query(sql)).rows as T[];
}

/** Builds a scratch schema at the state just before the target migration. */
async function buildSchema(schema: string): Promise<void> {
  await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await client.query(`CREATE SCHEMA "${schema}"`);
  await client.query(`SET search_path TO "${schema}"`);
  for (const name of earlier) await client.query(migrationSql(name));
}

/** A household with one income source and one committed item, each with a period. */
const SEED_ITEMS = `
  INSERT INTO households (id, name, updated_at) VALUES ('h1', 'Test Household', now());
  INSERT INTO "Subcategory" (id, "householdId", tier, name, "updatedAt") VALUES
    ('sub-inc', 'h1', 'income', 'Salary', now()),
    ('sub-com', 'h1', 'committed', 'Housing', now());
  INSERT INTO "IncomeSource" (id, "householdId", "subcategoryId", name, frequency, "dueDate", "updatedAt")
    VALUES ('inc-1', 'h1', 'sub-inc', 'Salary', 'monthly', '2026-01-28', now());
  INSERT INTO "CommittedItem" (id, "householdId", "subcategoryId", name, "dueDate", "updatedAt")
    VALUES ('com-1', 'h1', 'sub-com', 'Rent', '2026-01-01', now());
  INSERT INTO item_amount_periods (id, "householdId", "itemType", "itemId", "startDate", "endDate", amount) VALUES
    ('p-inc-1', 'h1', 'income_source', 'inc-1', '2025-01-01', '2025-12-31', 3000),
    ('p-inc-2', 'h1', 'income_source', 'inc-1', '2026-01-01', NULL, 3200),
    ('p-com-1', 'h1', 'committed_item', 'com-1', '2025-06-01', NULL, 900);
`;

beforeAll(async () => {
  await client.connect();

  await buildSchema(SCHEMA);
  await client.query(SEED_ITEMS);
  await client.query(`
    -- History rows: two a period records, one for an item that is gone.
    INSERT INTO "WaterfallHistory" (id, "householdId", "itemType", "itemId", value, "recordedAt") VALUES
      ('wh-old-salary', 'h1', 'income_source', 'inc-1', 3000, '2025-03-15 09:30:00'),
      ('wh-rent', 'h1', 'committed_item', 'com-1', 900, '2026-02-01 00:00:00'),
      ('wh-orphan', 'h1', 'committed_item', 'gone', 55, '2025-03-01 00:00:00');
    -- Rows of the removed purchases planner, review wizard and undo-import.
    INSERT INTO "PurchaseItem" (id, "householdId", "yearAdded", name, "estimatedCost", "updatedAt")
      VALUES ('pi-1', 'h1', 2026, 'Sofa', 800, now());
    INSERT INTO "PlannerYearBudget" (id, "householdId", year, "purchaseBudget", "giftBudget", "updatedAt")
      VALUES ('pyb-1', 'h1', 2026, 1500, 400, now());
    INSERT INTO "ReviewSession" (id, "householdId", "updatedAt") VALUES ('rs-1', 'h1', now());
    INSERT INTO import_backups (id, "householdId", data, "expiresAt")
      VALUES ('ib-1', 'h1', '{}', now() + interval '1 day');
  `);
  await client.query(migrationSql(TARGET));
  await client.query(migrationSql(TARGET));
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  await client.query(`DROP SCHEMA IF EXISTS "${GUARD_SCHEMA}" CASCADE`);
  await client.end();
});

async function tableExists(name: string): Promise<boolean> {
  const [row] = await rows<{ t: string | null }>(`SELECT to_regclass('"${name}"')::text AS t`);
  return row?.t != null;
}

describe("feature-cleanup migration on old-shape data", () => {
  it("drops WaterfallHistory once every row is represented or orphaned", async () => {
    expect(await tableExists("WaterfallHistory")).toBe(false);
  });

  it("keeps the items and their amount periods", async () => {
    const periods = await rows<{ id: string; amount: number }>(
      `SELECT id, amount FROM item_amount_periods ORDER BY id`
    );
    expect(periods).toEqual([
      { id: "p-com-1", amount: 900 },
      { id: "p-inc-1", amount: 3000 },
      { id: "p-inc-2", amount: 3200 },
    ]);
    const [items] = await rows<{ n: string }>(
      `SELECT (SELECT count(*) FROM "IncomeSource") + (SELECT count(*) FROM "CommittedItem") AS n`
    );
    expect(Number(items?.n)).toBe(2);
  });

  it("drops the removed features' tables, enums and the purchase budget", async () => {
    expect(await tableExists("PurchaseItem")).toBe(false);
    expect(await tableExists("ReviewSession")).toBe(false);
    expect(await tableExists("import_backups")).toBe(false);
    const enums = await rows<{ typname: string }>(
      `SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE n.nspname = '${SCHEMA}' AND t.typname IN ('PurchasePriority', 'PurchaseStatus')`
    );
    expect(enums).toEqual([]);
  });

  it("keeps the gift budget", async () => {
    const budgets = await rows<Record<string, unknown>>(`SELECT * FROM "PlannerYearBudget"`);
    expect(budgets).toHaveLength(1);
    expect(budgets[0]).toMatchObject({ id: "pyb-1", year: 2026, giftBudget: 400 });
    expect(budgets[0]).not.toHaveProperty("purchaseBudget");
  });
});

describe("feature-cleanup migration with history no period represents", () => {
  it("stops with an error and leaves the history table in place", async () => {
    await buildSchema(GUARD_SCHEMA);
    await client.query(SEED_ITEMS);
    // 2800 was never a period amount for inc-1, so no period records it.
    await client.query(`
      INSERT INTO "WaterfallHistory" (id, "householdId", "itemType", "itemId", value, "recordedAt")
        VALUES ('wh-unknown', 'h1', 'income_source', 'inc-1', 2800, '2025-05-01 00:00:00');
    `);

    await client.query("BEGIN");
    let error: unknown;
    try {
      await client.query(migrationSql(TARGET));
    } catch (e) {
      error = e;
    }
    await client.query("ROLLBACK");

    expect(String(error)).toContain("no amount period represents");
    const remaining = await rows<{ id: string }>(`SELECT id FROM "WaterfallHistory"`);
    expect(remaining).toEqual([{ id: "wh-unknown" }]);
    expect(await tableExists("PurchaseItem")).toBe(true);
  });
});
