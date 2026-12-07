/**
 * Isolated test runner for `bun test`, shared by apps/backend and apps/frontend.
 *
 * Bun's mock.module() patches the global module cache, so mocks defined in one
 * test file leak into every other file within the same process. This runner
 * spawns a separate `bun test` process per file to guarantee isolation.
 *
 * Each app keeps a thin `scripts/run-tests.ts` that calls {@link runIsolatedTests}
 * with its own test glob, preloads and concurrency.
 *
 *   bun scripts/run-tests.ts                 # every test file
 *   bun scripts/run-tests.ts auth            # files whose path contains "auth"
 *   bun scripts/run-tests.ts --coverage      # one lcov report per file under coverage/
 *   bun scripts/run-tests.ts --jobs=4        # run up to 4 files at once
 *   bun scripts/run-tests.ts --watch         # re-run affected files on save
 */

import { Glob } from "bun";
import { rmSync } from "node:fs";
import { availableParallelism } from "node:os";
import { basename, resolve } from "node:path";

// Where each isolated test subprocess writes its lcov report under --coverage.
// The repo-root coverage gate (scripts/check-coverage.ts) merges every
// coverage/**/lcov.info into true whole-codebase coverage.
export const COVERAGE_DIR = "coverage";

export interface RunnerConfig {
  /** Package path from the repo root, for messages (e.g. "apps/backend"). */
  packageName: string;
  /** Directory, relative to the package, that holds the test files. */
  testDir: string;
  /** Glob of test files inside `testDir`. */
  testGlob: string;
  /** Files preloaded into every test process, in order. */
  preloads: string[];
  /**
   * How many test files may run at once when `--jobs` is not given. Use 1 for
   * suites whose tests share one database.
   */
  defaultConcurrency: number;
  /** Source files to watch in `--watch` mode. */
  watchGlobs?: string[];
}

export interface RunnerArgs {
  coverage: boolean;
  watch: boolean;
  filter: string | undefined;
  jobs: number | undefined;
}

export function parseArgs(argv: string[]): RunnerArgs {
  const jobsArg = argv.find((a) => a.startsWith("--jobs="));
  const jobs = jobsArg ? Number(jobsArg.slice("--jobs=".length)) : undefined;
  if (jobs !== undefined && (!Number.isInteger(jobs) || jobs < 1)) {
    throw new Error(`--jobs must be a positive whole number, got "${jobsArg}"`);
  }
  return {
    coverage: argv.includes("--coverage"),
    watch: argv.includes("--watch"),
    filter: argv.find((a) => !a.startsWith("--")),
    jobs,
  };
}

/** Half the machine's cores (at least one): leaves room for the tests' own work. */
export function halfTheCores(): number {
  return Math.max(1, Math.floor(availableParallelism() / 2));
}

/** Filter discovered test files by an optional substring pattern. */
export function filterTestFiles(files: string[], pattern: string | undefined): string[] {
  if (!pattern) return files;
  return files.filter((f) => f.includes(pattern));
}

/**
 * Map a changed source file to the test files that should re-run.
 *
 * Heuristic (in order):
 *   1. If the changed file is itself a test file, return it.
 *   2. If a sibling test exists with the same base name (`foo.service.ts` → `foo.service.test.ts`,
 *      `Foo.tsx` → `Foo.test.tsx`), return it.
 *   3. Otherwise, fall back to all test files matching the active filter (or [] when no filter).
 */
export function mapSourceToTestFiles(
  changedPath: string,
  allTestFiles: string[],
  filterPattern?: string
): string[] {
  const name = basename(changedPath);

  if (/\.test\.tsx?$/.test(name)) {
    const match = allTestFiles.find((f) => basename(f) === name);
    return match ? [match] : [];
  }

  const expected = new Set([
    name.replace(/\.(tsx?)$/, ".test.$1"),
    name.replace(/\.tsx?$/, ".test.ts"),
    name.replace(/\.tsx?$/, ".test.tsx"),
  ]);
  const sibling = allTestFiles.find((f) => expected.has(basename(f)));
  if (sibling) return [sibling];

  return filterPattern ? filterTestFiles(allTestFiles, filterPattern) : [];
}

export function discoverTestFiles(config: RunnerConfig): string[] {
  return Array.from(new Glob(config.testGlob).scanSync(config.testDir)).sort();
}

interface FileResult {
  file: string;
  passed: boolean;
}

async function runOne(
  config: RunnerConfig,
  file: string,
  index: number,
  coverage: boolean,
  live: boolean
): Promise<FileResult> {
  // An absolute path makes bun treat it as one exact file, not a pattern:
  // `bun test src/foo.test.ts` would also pick up `foo.test.tsx` in the same
  // process, leaking mock.module() between them.
  const filePath = resolve(config.testDir, file);
  // Each subprocess writes lcov to its own dir so per-file reports never
  // overwrite each other; the gate merges them into true coverage.
  const coverageArgs = coverage
    ? [
        "--coverage",
        "--coverage-reporter=text",
        "--coverage-reporter=lcov",
        `--coverage-dir=${COVERAGE_DIR}/${index}`,
      ]
    : [];
  const preloadArgs = config.preloads.flatMap((p) => ["--preload", p]);
  const proc = Bun.spawn(["bun", "test", ...coverageArgs, ...preloadArgs, filePath], {
    stdout: live ? "inherit" : "pipe",
    stderr: live ? "inherit" : "pipe",
    env: process.env,
  });

  if (live) {
    return { file, passed: (await proc.exited) === 0 };
  }

  // Run in parallel: hold each file's output and print it whole, so files
  // never interleave.
  const [out, err, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  process.stdout.write(out);
  process.stderr.write(err);
  return { file, passed: exitCode === 0 };
}

/** Run the given files, `concurrency` at a time. Resolves to the exit code. */
export async function runFiles(
  config: RunnerConfig,
  files: string[],
  options: { coverage: boolean; concurrency: number }
): Promise<number> {
  if (files.length === 0) {
    console.log("No test files matched.");
    return 0;
  }

  const concurrency = Math.min(options.concurrency, files.length);
  console.log(
    `Running ${files.length} test file(s) with per-file isolation` +
      (concurrency > 1 ? `, ${concurrency} at a time` : "") +
      "...\n"
  );

  // Start each coverage run from a clean slate so stale reports from deleted
  // test files can't inflate the merged total.
  if (options.coverage) rmSync(COVERAGE_DIR, { recursive: true, force: true });

  const results: FileResult[] = [];
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const index = next++;
      results.push(await runOne(config, files[index]!, index, options.coverage, concurrency === 1));
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));

  const failures = results.filter((r) => !r.passed).map((r) => `${config.testDir}/${r.file}`);
  const passed = results.length - failures.length;

  console.log(`\n${"=".repeat(50)}`);
  console.log(`Test files: ${results.length} total, ${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.log(`\nFailed files:`);
    for (const f of failures.sort()) console.log(`  - ${f}`);
  }

  if (options.coverage) {
    console.log(
      `\nwrote per-file lcov under ${config.packageName}/${COVERAGE_DIR}/ — run \`bun run coverage:check\` from the repo root for true coverage.`
    );
  }

  return failures.length > 0 ? 1 : 0;
}

/** Entry point for an app's `scripts/run-tests.ts`. */
export async function runIsolatedTests(
  config: RunnerConfig,
  argv: string[] = process.argv.slice(2)
): Promise<never> {
  const args = parseArgs(argv);
  const testFiles = discoverTestFiles(config);
  const concurrency = args.jobs ?? config.defaultConcurrency;

  if (args.watch) {
    const { startWatchMode } = await import("./test-watch");
    await startWatchMode({
      testFiles,
      filterPattern: args.filter,
      watchGlobs: config.watchGlobs ?? [`${config.testDir}/**/*.{ts,tsx}`],
      runFiles: (files) => runFiles(config, files, { coverage: false, concurrency }),
    });
    process.exit(0);
  }

  process.exit(
    await runFiles(config, filterTestFiles(testFiles, args.filter), {
      coverage: args.coverage,
      concurrency,
    })
  );
}
