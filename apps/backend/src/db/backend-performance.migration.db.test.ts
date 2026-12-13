import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { Client } from "pg";

// Runs the backend-performance migration against data in the shape it had
// before: a scratch schema is built from every earlier migration, seeded with
// old rows, then migrated (twice, to show the migration is safe to re-run).
// The scratch schema keeps the shared test database's own tables untouched.

const MIGRATIONS_DIR = join(import.meta.dir, "../../prisma/migrations");
const TARGET = "20261208000000_backend_performance";
const SCHEMA = "migration_test_backend_performance";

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

type SnapshotRow = {
  id: string;
  income: number | null;
  committed: number | null;
  discretionary: number | null;
  surplus: number | null;
  assetsTotal: number | null;
  data: unknown;
};

const FULL_PAYLOAD = {
  income: { total: 4200.5 },
  committed: { monthlyTotal: 1500.25, monthlyAvg12: 99.75 },
  discretionary: { total: 600 },
  surplus: { amount: 2000.5 },
  assetsTotal: 123456.78,
  incomeTotalMonthly: 4200.5,
};

beforeAll(async () => {
  await client.connect();
  await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  await client.query(`CREATE SCHEMA "${SCHEMA}"`);
  await client.query(`SET search_path TO "${SCHEMA}"`);
  for (const name of earlier) await client.query(migrationSql(name));

  // Old-shape rows: payload-only snapshots, a device, two-factor columns and
  // the ISA year-start settings.
  await client.query(`
    INSERT INTO users (id, email, password_hash, name, updated_at, two_factor_enabled)
      VALUES ('u1', 'jane@example.com', 'x', 'Jane Smith', now(), false);
    INSERT INTO households (id, name, updated_at) VALUES ('h1', 'Test Household', now());
    INSERT INTO devices (id, user_id, device_name, device_type, sync_token)
      VALUES ('d1', 'u1', 'Laptop', 'web', 't');
    INSERT INTO "HouseholdSettings" (id, "householdId", "isaYearStartMonth", "isaYearStartDay", "updatedAt")
      VALUES ('s1', 'h1', 5, 1, now());
  `);
  await client.query(
    `INSERT INTO "Snapshot" (id, "householdId", name, "isAuto", data, "createdAt") VALUES
      ('full', 'h1', 'auto:2026-01-02', true, $1, '2026-01-02'),
      ('no-assets', 'h1', 'auto:2026-01-03', true, $2, '2026-01-03'),
      ('no-committed', 'h1', 'auto:init', true, $3, '2026-01-01'),
      ('odd-types', 'h1', 'Named', false, $4, '2026-01-04'),
      ('empty', 'h1', 'Empty', false, '{}', '2026-01-05')`,
    [
      JSON.stringify(FULL_PAYLOAD),
      JSON.stringify({
        income: { total: 10 },
        committed: { monthlyTotal: 3 },
        discretionary: { total: 2 },
        surplus: { amount: 5 },
      }),
      JSON.stringify({
        income: { total: -150 },
        discretionary: { total: 0 },
        surplus: { amount: -150 },
        assetsTotal: 0,
      }),
      JSON.stringify({ income: { total: "12" }, committed: null, surplus: 5, assetsTotal: "x" }),
    ]
  );

  await client.query(migrationSql(TARGET));
  // Replaying every migration is heavy DDL: allow for a machine busy with
  // other test files running in parallel.
}, 30_000);

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  await client.end();
});

async function snapshots(): Promise<Record<string, SnapshotRow>> {
  const list = await rows<SnapshotRow>(
    `SELECT id, income, committed, discretionary, surplus, "assetsTotal", data FROM "Snapshot"`
  );
  return Object.fromEntries(list.map((r) => [r.id, r]));
}

describe("backend-performance migration on old-shape data", () => {
  it("fills the totals columns from each snapshot's payload", async () => {
    const s = await snapshots();
    expect(s.full).toMatchObject({
      income: 4200.5,
      committed: 1600, // monthlyTotal + monthlyAvg12
      discretionary: 600,
      surplus: 2000.5,
      assetsTotal: 123456.78,
    });
    // A missing committed part counts as 0; a missing figure stays NULL.
    expect(s["no-assets"]).toMatchObject({ income: 10, committed: 3, assetsTotal: null });
    expect(s["no-committed"]).toMatchObject({
      income: -150,
      committed: null,
      discretionary: 0,
      surplus: -150,
      assetsTotal: 0,
    });
  });

  it("leaves a column NULL where the payload holds no number, as the sparkline skipped it", async () => {
    const s = await snapshots();
    for (const id of ["odd-types", "empty"]) {
      expect(s[id]).toMatchObject({
        income: null,
        committed: null,
        discretionary: null,
        surplus: null,
        assetsTotal: null,
      });
    }
  });

  it("keeps every payload unchanged", async () => {
    const s = await snapshots();
    expect(s.full!.data).toEqual(FULL_PAYLOAD);
    expect(s.empty!.data).toEqual({});
  });

  it("drops the unused table and columns", async () => {
    const [state] = await rows<{ devices: string | null; tf: string; isa: string }>(`
      SELECT to_regclass('devices')::text AS devices,
        (SELECT count(*) FROM information_schema.columns
          WHERE table_schema = '${SCHEMA}' AND table_name = 'users'
            AND column_name LIKE 'two_factor%') AS tf,
        (SELECT count(*) FROM information_schema.columns
          WHERE table_schema = '${SCHEMA}' AND table_name = 'HouseholdSettings'
            AND column_name LIKE 'isaYearStart%') AS isa`);
    expect(state).toEqual({ devices: null, tf: "0", isa: "0" });
    // The rows that held them are still there.
    expect(await rows(`SELECT id FROM users`)).toEqual([{ id: "u1" }]);
    expect(await rows(`SELECT id FROM "HouseholdSettings"`)).toEqual([{ id: "s1" }]);
  });

  it("swaps the indexes", async () => {
    const names = (
      await rows<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE schemaname = '${SCHEMA}'`
      )
    ).map((r) => r.indexname);
    expect(names).toEqual(
      expect.arrayContaining([
        "audit_logs_created_at_idx",
        "refresh_tokens_expires_at_idx",
        "refresh_tokens_session_expires_at_idx",
        "Snapshot_householdId_isAuto_createdAt_idx",
      ])
    );
    for (const dropped of [
      "audit_logs_action_idx",
      "audit_logs_household_id_idx",
      "item_amount_periods_itemType_itemId_idx",
      "members_household_id_idx",
      "GiftPerson_householdId_idx",
      "GiftEvent_householdId_idx",
    ]) {
      expect(names).not.toContain(dropped);
    }
  });

  it("is safe to run again, and never overwrites a value already in a column", async () => {
    await client.query(`UPDATE "Snapshot" SET income = 1 WHERE id = 'full'`);
    const before = await snapshots();

    await client.query(migrationSql(TARGET));

    const after = await snapshots();
    expect(after).toEqual(before);
    expect(after.full!.income).toBe(1);
  });
});
