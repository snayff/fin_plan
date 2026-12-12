/**
 * Backend tests, one `bun test` process per file (see scripts/isolated-test-runner.ts).
 * Files run one at a time: the database tests share one test database.
 */

import { runIsolatedTests } from "../../../scripts/isolated-test-runner";

await runIsolatedTests({
  packageName: "apps/backend",
  testDir: "src",
  testGlob: "**/*.test.ts",
  preloads: ["./src/test/setup.ts"],
  defaultConcurrency: 1,
  watchGlobs: ["src/**/*.ts"],
});
