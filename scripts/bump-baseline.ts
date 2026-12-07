/**
 * Lock in coverage gains.
 *
 * After adding tests, run this to raise coverage-baseline.json to the freshly
 * measured true coverage so the ratchet can never slip back below it. Run the
 * suites with --coverage first (so lcov exists under each package's coverage/).
 *
 *   bun scripts/bump-baseline.ts            # raise every measured package
 *   bun scripts/bump-baseline.ts apps/backend   # raise one package only
 *   bun scripts/bump-baseline.ts --reset    # set to current, even if lower
 *   bun scripts/bump-baseline.ts --reset --from coverage-current.json
 *
 * `--from <file>` takes the current numbers from a coverage-current.json (the
 * CI "coverage-report" artefact) instead of local lcov. CI runs on Linux, and
 * Bun's line counts differ by platform, so a reset should use CI's numbers.
 *
 * `--reset` is only for when the measurement itself changes (for example the
 * gate starts counting files it used to miss), never to hide a real drop. It
 * lowers the baseline, so the PR diff of coverage-baseline.json shows it.
 *
 * Baselines are capped at the 90/90 TARGET: once a metric reaches the goal we
 * pin its floor at 90 rather than letting the required margin creep above it.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { collectCurrentCoverage, TARGET, type PackageCoverage } from "./check-coverage";

const BASELINE_PATH = "coverage-baseline.json";

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

const reset = process.argv.includes("--reset");
const args = process.argv.slice(2);
const fromIndex = args.indexOf("--from");
const fromPath = fromIndex >= 0 ? args[fromIndex + 1] : undefined;
if (fromIndex >= 0 && !fromPath) {
  console.error("--from needs a path to a coverage-current.json");
  process.exit(1);
}
const only = args.find((a, i) => !a.startsWith("--") && (fromIndex < 0 || i !== fromIndex + 1));

const baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8")) as Record<string, PackageCoverage>;
const current: Record<string, PackageCoverage> = fromPath
  ? (JSON.parse(readFileSync(fromPath, "utf8")) as Record<string, PackageCoverage>)
  : collectCurrentCoverage();

let changed = false;
for (const [pkg, cur] of Object.entries(current)) {
  if (only && pkg !== only) continue;
  const prev = baseline[pkg] ?? { functions: 0, lines: 0 };
  const next: PackageCoverage = {
    functions: Math.max(
      reset ? 0 : prev.functions,
      Math.min(round1(cur.functions), TARGET.functions)
    ),
    lines: Math.max(reset ? 0 : prev.lines, Math.min(round1(cur.lines), TARGET.lines)),
  };
  if (next.functions !== prev.functions || next.lines !== prev.lines) {
    changed = true;
    console.log(
      `${pkg}: functions ${prev.functions}% → ${next.functions}%, lines ${prev.lines}% → ${next.lines}%`
    );
  }
  baseline[pkg] = next;
}

if (!changed) {
  console.log(`baseline already up to date — nothing to ${reset ? "reset" : "raise"}.`);
} else {
  writeFileSync(BASELINE_PATH, JSON.stringify(baseline, null, 2) + "\n");
  console.log(`\nwrote ${BASELINE_PATH}`);
}
