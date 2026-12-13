import { describe, expect, it } from "bun:test";
import { TEST_DATABASE_URL_DEFAULT, workerDatabaseUrl } from "./worker-db";

describe("workerDatabaseUrl", () => {
  it("uses the local test database by default", () => {
    expect(workerDatabaseUrl({})).toBe(TEST_DATABASE_URL_DEFAULT);
  });

  it("honours TEST_DATABASE_URL outside a parallel run", () => {
    const url = "postgresql://u:p@db:5433/other_test";
    expect(workerDatabaseUrl({ TEST_DATABASE_URL: url, BUN_TEST_WORKER_ID: "2" })).toBe(url);
  });

  it("points each parallel worker at its own clone, keeping credentials and query", () => {
    expect(
      workerDatabaseUrl({
        TEST_DATABASE_URL: "postgresql://u:p@db:5433/finplan_test?schema=public",
        FINPLAN_TEST_DB_PREFIX: "finplan_test_123_w",
        BUN_TEST_WORKER_ID: "3",
      })
    ).toBe("postgresql://u:p@db:5433/finplan_test_123_w3?schema=public");
  });
});
