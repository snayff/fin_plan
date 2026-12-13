/**
 * Which database a backend test process uses.
 *
 * `scripts/run-tests.ts` clones the test database once per `bun test --parallel`
 * worker and passes the clones' name prefix in FINPLAN_TEST_DB_PREFIX; each
 * worker then uses `<prefix><BUN_TEST_WORKER_ID>`, so tests that TRUNCATE every
 * table never race another worker. Without the prefix (a single file run with
 * `bun run test:file`) the test database itself is used.
 */

export const TEST_DATABASE_URL_DEFAULT =
  "postgresql://finplan:finplan_dev_password@localhost:5432/finplan_test";

export function workerDatabaseUrl(env: Record<string, string | undefined>): string {
  const base = env.TEST_DATABASE_URL ?? TEST_DATABASE_URL_DEFAULT;
  const prefix = env.FINPLAN_TEST_DB_PREFIX;
  const worker = env.BUN_TEST_WORKER_ID;
  if (!prefix || !worker) return base;
  const url = new URL(base);
  url.pathname = `/${prefix}${worker}`;
  return url.toString();
}
