/**
 * Backend tests: `bun test --parallel`, with one Postgres database per worker.
 *
 * `--parallel` runs each file in a fresh global (it implies `--isolate`), so
 * mock.module() cannot leak between files. The DB-backed tests TRUNCATE every
 * table (src/test/helpers/test-db.ts), so workers cannot share one database:
 *
 *   1. migrations are applied to the test database, which becomes the template;
 *   2. it is cloned once per worker (`CREATE DATABASE … TEMPLATE …`);
 *   3. `bun test --parallel=N` runs, and src/test/setup.ts points each worker
 *      (BUN_TEST_WORKER_ID 1..N) at its own clone;
 *   4. the clones are dropped.
 *
 *   bun scripts/run-tests.ts                 # every test file
 *   bun scripts/run-tests.ts src/routes      # any `bun test` filter or flag
 *   bun scripts/run-tests.ts --parallel=4    # cap the workers (default: one per core)
 *   bun scripts/run-tests.ts --coverage      # lcov to coverage/lcov.info (bunfig.toml)
 *
 * The test database comes from TEST_DATABASE_URL, else the local Docker one.
 */

import { SQL } from "bun";
import { readdirSync } from "node:fs";
import { availableParallelism } from "node:os";
import { TEST_DATABASE_URL_DEFAULT } from "../src/test/worker-db";

const templateUrl = process.env.TEST_DATABASE_URL ?? TEST_DATABASE_URL_DEFAULT;
const template = new URL(templateUrl).pathname.slice(1);
const prefix = `${template}_${process.pid}_w`;

const args = process.argv.slice(2);
const parallelArg = args.find((a) => a.startsWith("--parallel"));
// Past about a dozen workers the database-heavy files contend for Postgres
// and the run gets no faster, so the default stops there.
const MAX_DEFAULT_WORKERS = 12;
const workers = parallelArg?.includes("=")
  ? Number(parallelArg.split("=")[1])
  : Math.min(availableParallelism(), MAX_DEFAULT_WORKERS);
if (!Number.isInteger(workers) || workers < 1) {
  throw new Error(`--parallel must be a positive whole number, got "${parallelArg}"`);
}
const passThrough = args.filter((a) => a !== parallelArg);

// Maintenance connection: CREATE/DROP DATABASE can't run while connected to
// either database involved.
const adminUrl = new URL(templateUrl);
adminUrl.pathname = "/postgres";
const admin = new SQL({ url: adminUrl.toString(), max: workers });

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** True when every migration in prisma/migrations is already applied to the template. */
async function templateIsCurrent(): Promise<boolean> {
  const wanted = readdirSync("prisma/migrations", { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
  const db = new SQL({ url: templateUrl, max: 1 });
  try {
    const rows: { migration_name: string }[] = await db`
      SELECT migration_name FROM _prisma_migrations
      WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
    const applied = new Set(rows.map((r) => r.migration_name));
    return wanted.every((name) => applied.has(name));
  } catch {
    return false; // no database or no migrations table yet
  } finally {
    await db.close(); // nothing may stay connected to a template while it is cloned
  }
}

/** `prisma migrate deploy` costs seconds, so it runs only when something is pending. */
async function migrateTemplate(): Promise<void> {
  if (await templateIsCurrent()) return;
  const result = Bun.spawnSync(["bunx", "prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: templateUrl },
    stdout: "pipe",
    stderr: "pipe",
  });
  if (result.exitCode !== 0) {
    process.stderr.write(result.stdout);
    process.stderr.write(result.stderr);
    throw new Error(
      `Could not migrate the test database ${template}. Is Postgres running (bun run start)?`
    );
  }
}

/** Drop worker databases left behind by runs that no longer exist (killed, crashed). */
async function dropStaleClones(): Promise<void> {
  const rows: { datname: string }[] = await admin`
    SELECT datname FROM pg_database WHERE datname LIKE ${`${template}\\_%\\_w%`}`;
  for (const { datname } of rows) {
    const pid = Number(datname.slice(template.length + 1).split("_w")[0]);
    if (!Number.isInteger(pid) || isAlive(pid)) continue;
    await admin.unsafe(`DROP DATABASE IF EXISTS ${quote(datname)} WITH (FORCE)`);
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Clone the template, retrying while another session is briefly connected to it. */
async function createClone(name: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await admin.unsafe(`CREATE DATABASE ${quote(name)} TEMPLATE ${quote(template)}`);
      return;
    } catch (err) {
      if (attempt >= 40 || !String(err).includes("being accessed by other users")) throw err;
      await Bun.sleep(250);
    }
  }
}

const clones = Array.from({ length: workers }, (_, i) => `${prefix}${i + 1}`);

async function dropClones(): Promise<void> {
  await Promise.all(
    clones.map((name) => admin.unsafe(`DROP DATABASE IF EXISTS ${quote(name)} WITH (FORCE)`))
  );
}

let exitCode: number;
try {
  await migrateTemplate();
  await dropStaleClones();
  await Promise.all(clones.map(createClone));

  const proc = Bun.spawn(["bun", "test", `--parallel=${workers}`, ...passThrough], {
    stdio: ["inherit", "inherit", "inherit"],
    env: { ...process.env, TEST_DATABASE_URL: templateUrl, FINPLAN_TEST_DB_PREFIX: prefix },
  });
  // Ctrl+C reaches the child too; wait for it so the clones still get dropped.
  process.on("SIGINT", () => {});
  exitCode = await proc.exited;
} finally {
  await dropClones();
  await admin.close();
}

process.exit(exitCode);
