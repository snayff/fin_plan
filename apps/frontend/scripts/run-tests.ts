/**
 * Frontend tests, one `bun test` process per file (see scripts/isolated-test-runner.ts).
 * The files share no state, so several run at once.
 */

import { halfTheCores, runIsolatedTests } from "../../../scripts/isolated-test-runner";

await runIsolatedTests({
  packageName: "apps/frontend",
  testDir: "src",
  testGlob: "**/*.test.{ts,tsx}",
  // Order matters: happy-dom must register its globals before setup.ts imports run.
  preloads: ["./src/test/happydom.ts", "./src/test/setup.ts"],
  defaultConcurrency: halfTheCores(),
  watchGlobs: ["src/**/*.{ts,tsx}"],
});
