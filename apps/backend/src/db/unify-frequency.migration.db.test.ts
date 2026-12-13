import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { Client } from "pg";

// Runs the unify-frequency migration against data in the shape it had before:
// a scratch schema is built from every earlier migration, seeded with old rows
// (income stored in the "IncomeFrequency" enum, with 'annual'), then migrated
// twice, to show the migration is safe to re-run. The scratch schema keeps the
// shared test database's own tables untouched.

const MIGRATIONS_DIR = join(import.meta.dir, "../../prisma/migrations");
const TARGET = "20261211000000_unify_frequency";
const SCHEMA = "migration_test_unify_frequency";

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

const OLD_FREQUENCIES = ["monthly", "annual", "one_off", "weekly", "quarterly"] as const;
const SPEND_TYPES = ["monthly", "yearly", "one_off", "weekly", "quarterly"] as const;

/** A snapshot payload the way the waterfall summary stored it. */
const SUMMARY_PAYLOAD = {
  income: {
    total: 2100,
    byType: [
      {
        type: "salary",
        sources: [
          { id: "inc-annual", name: "Bonus", frequency: "annual", amount: 1200 },
          { id: "inc-monthly", name: "Pay", frequency: "monthly", amount: 2000 },
        ],
      },
    ],
  },
  committed: { bills: [{ id: "c-yearly", name: "Insurance", spendType: "yearly" }] },
  // A name that merely contains the text must not change.
  notes: 'see "frequency": "annual" in the old docs',
};

beforeAll(async () => {
  await client.connect();
  await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  await client.query(`CREATE SCHEMA "${SCHEMA}"`);
  await client.query(`SET search_path TO "${SCHEMA}"`);
  for (const name of earlier) await client.query(migrationSql(name));

  await client.query(`
    INSERT INTO households (id, name, updated_at) VALUES ('h1', 'Test Household', now());
    INSERT INTO "Subcategory" (id, "householdId", tier, name, "updatedAt") VALUES
      ('sub-inc', 'h1', 'income', 'Salary', now()),
      ('sub-com', 'h1', 'committed', 'Bills', now()),
      ('sub-dis', 'h1', 'discretionary', 'Fun', now());
  `);
  for (const f of OLD_FREQUENCIES) {
    await client.query(
      `INSERT INTO "IncomeSource" (id, "householdId", "subcategoryId", name, frequency, "dueDate", "updatedAt")
       VALUES ($1, 'h1', 'sub-inc', $2, $3::"IncomeFrequency", '2026-01-25', now())`,
      [`inc-${f}`, `Income ${f}`, f]
    );
  }
  for (const t of SPEND_TYPES) {
    await client.query(
      `INSERT INTO "CommittedItem" (id, "householdId", "subcategoryId", name, "spendType", "dueDate", "updatedAt")
       VALUES ($1, 'h1', 'sub-com', $2, $3::"SpendType", '2026-03-01', now())`,
      [`com-${t}`, `Committed ${t}`, t]
    );
    await client.query(
      `INSERT INTO "DiscretionaryItem" (id, "householdId", "subcategoryId", name, "spendType", "updatedAt")
       VALUES ($1, 'h1', 'sub-dis', $2, $3::"SpendType", now())`,
      [`dis-${t}`, `Discretionary ${t}`, t]
    );
  }
  await client.query(
    `INSERT INTO "Snapshot" (id, "householdId", name, "isAuto", data, "createdAt") VALUES
      ('with-annual', 'h1', 'auto:2026-01-01', true, $1, '2026-01-01'),
      ('without', 'h1', 'Named', false, $2, '2026-01-02')`,
    [JSON.stringify(SUMMARY_PAYLOAD), JSON.stringify({ income: { total: 5 } })]
  );

  await client.query(migrationSql(TARGET));
  // Replaying every migration is heavy DDL: allow for a machine busy with
  // other test files running in parallel.
}, 30_000);

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  await client.end();
});

async function frequencies(table: string, column: string): Promise<Record<string, string>> {
  const list = await rows<{ id: string; value: string }>(
    `SELECT id, "${column}"::text AS value FROM "${table}" ORDER BY id`
  );
  return Object.fromEntries(list.map((r) => [r.id, r.value]));
}

async function enumTypes(): Promise<string[]> {
  const list = await rows<{ typname: string }>(
    `SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
     WHERE n.nspname = '${SCHEMA}' AND t.typname IN ('Frequency', 'SpendType', 'IncomeFrequency')
     ORDER BY t.typname`
  );
  return list.map((r) => r.typname);
}

function checks() {
  it("turns 'annual' income into 'yearly' and keeps every other income value", async () => {
    expect(await frequencies("IncomeSource", "frequency")).toEqual({
      "inc-annual": "yearly",
      "inc-monthly": "monthly",
      "inc-one_off": "one_off",
      "inc-quarterly": "quarterly",
      "inc-weekly": "weekly",
    });
  });

  it("leaves committed and discretionary values unchanged", async () => {
    const expected = (prefix: string) =>
      Object.fromEntries(SPEND_TYPES.map((t) => [`${prefix}-${t}`, t]));
    expect(await frequencies("CommittedItem", "spendType")).toEqual(expected("com"));
    expect(await frequencies("DiscretionaryItem", "spendType")).toEqual(expected("dis"));
  });

  it("leaves one enum, Frequency, used by all three item tables", async () => {
    expect(await enumTypes()).toEqual(["Frequency"]);
    const columns = await rows<{ table_name: string; udt_name: string }>(
      `SELECT table_name, udt_name FROM information_schema.columns
       WHERE table_schema = '${SCHEMA}'
         AND (table_name, column_name) IN
           (('IncomeSource', 'frequency'), ('CommittedItem', 'spendType'), ('DiscretionaryItem', 'spendType'))
       ORDER BY table_name`
    );
    expect(columns.map((c) => c.udt_name)).toEqual(["Frequency", "Frequency", "Frequency"]);
    const labels = await rows<{ enumlabel: string }>(
      `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
       JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE n.nspname = '${SCHEMA}' AND t.typname = 'Frequency' ORDER BY e.enumsortorder`
    );
    expect(labels.map((l) => l.enumlabel)).toEqual([...SPEND_TYPES]);
  });

  it("rewrites the income frequency inside snapshot payloads and nothing else", async () => {
    const list = await rows<{ id: string; data: unknown }>(
      `SELECT id, data FROM "Snapshot" ORDER BY id`
    );
    const byId = Object.fromEntries(list.map((r) => [r.id, r.data]));
    expect(byId["with-annual"]).toEqual({
      ...SUMMARY_PAYLOAD,
      income: {
        ...SUMMARY_PAYLOAD.income,
        byType: [
          {
            type: "salary",
            sources: [
              { id: "inc-annual", name: "Bonus", frequency: "yearly", amount: 1200 },
              { id: "inc-monthly", name: "Pay", frequency: "monthly", amount: 2000 },
            ],
          },
        ],
      },
    });
    expect(byId.without).toEqual({ income: { total: 5 } });
  });
}

describe("unify-frequency migration on old-shape data", () => {
  checks();
});

describe("unify-frequency migration run a second time", () => {
  beforeAll(async () => {
    await client.query(migrationSql(TARGET));
  });
  checks();
});
