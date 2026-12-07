/**
 * Coverage gap-finder.
 *
 * Lists source files with the most uncovered lines so you can target the
 * highest-leverage tests first. Run the suites with --coverage beforehand so
 * each package's lcov exists under <package>/coverage/.
 *
 *   bun scripts/coverage-gaps.ts                  # all packages, top 25
 *   bun scripts/coverage-gaps.ts apps/backend     # one package
 *   bun scripts/coverage-gaps.ts apps/frontend 40 # one package, top 40
 */

import { PACKAGES, packageFileCoverage } from "./check-coverage";
import { fileGaps } from "./coverage-lcov";

const args = process.argv.slice(2);
const pkgArg = args.find((a) => !/^\d+$/.test(a));
const limit = Number(args.find((a) => /^\d+$/.test(a)) ?? 25);

const packages = pkgArg ? { [pkgArg]: PACKAGES[pkgArg] } : PACKAGES;

for (const [pkg, spec] of Object.entries(packages)) {
  if (!spec) {
    console.error(`unknown package "${pkg}" — known: ${Object.keys(PACKAGES).join(", ")}`);
    process.exit(1);
  }
  // Files no test loads are listed too, at 0% (their line counts are estimates).
  const gaps = fileGaps(packageFileCoverage(pkg, spec)).filter((g) => g.linesUncovered > 0);
  console.log(`\n${pkg} — top ${Math.min(limit, gaps.length)} files by uncovered lines:`);
  if (gaps.length === 0) {
    console.log("  (no uncovered lines 🎉)");
    continue;
  }
  for (const g of gaps.slice(0, limit)) {
    const loc = `${g.linesHit}/${g.linesFound} lines`.padEnd(16);
    console.log(
      `  ${String(g.linesUncovered).padStart(4)} uncovered  ${loc} ${g.lines.toFixed(1).padStart(5)}%  ${g.file}`
    );
  }
}
