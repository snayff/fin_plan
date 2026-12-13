/**
 * True whole-codebase coverage from merged lcov.
 *
 * Each package's `bun test --parallel --coverage` run writes one lcov report
 * (already merged across its test files), and CI gathers one per package; older
 * runs and other layouts can leave several. A
 * naive "mean of each file's coverage %" systematically understates real
 * coverage (it weights a tiny file the same as a huge one, folds in test
 * infrastructure files, and — fatally — can never trend to 90% because every
 * new test file dilutes the average).
 *
 * Instead we MERGE every lcov record by source file and compute coverage over
 * the actual line/function counts of the whole codebase:
 *
 *   lines     = covered lines / total lines     (a line is covered if ANY run hit it)
 *   functions = hit functions  / total functions
 *
 * Line coverage is exact: bun emits per-line `DA:<line>,<hits>` records, so we
 * union hit counts across every run that loaded the file. Bun's lcov does not
 * emit per-function `FN`/`FNDA` detail (only aggregate `FNF`/`FNH` per file),
 * so when several reports cover one file we take the best single report's
 * hit count — a slight underestimate, never an overestimate. (Within one
 * `bun test` run, Bun merges function hits across test files exactly.)
 *
 * Bun's lcov only lists files some test loaded, so a source file no test
 * imports would be missing from the denominator and coverage overstated.
 * {@link addUnloadedSources} adds every such file at 0%, so the figure is over
 * the package's whole source tree. Test files and test helpers are not source
 * and are left out of the totals either way.
 */

import { Glob } from "bun";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface FileCoverage {
  /** line number -> max hits observed across all merged runs */
  lineHits: Map<number, number>;
  /** functions found in the file (stable across runs) */
  fnFound: number;
  /** best (max) functions-hit count observed across runs */
  fnHit: number;
  /** true when no test loaded the file, so its counts are estimated */
  unloaded?: boolean;
}

export interface CoverageSummary {
  functions: number;
  lines: number;
  /** raw counts, useful for reporting and tests */
  linesFound: number;
  linesHit: number;
  functionsFound: number;
  functionsHit: number;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Parse lcov text into the accumulator, merging with any records already
 * present for the same source file. Call repeatedly to merge many reports.
 */
export function parseLcovInto(acc: Map<string, FileCoverage>, content: string): void {
  let current: FileCoverage | null = null;

  for (const raw of content.split("\n")) {
    const line = raw.trim();

    if (line.startsWith("SF:")) {
      // Windows runs write `src\foo.ts`; key every file as `src/foo.ts`.
      const name = line.slice(3).replaceAll("\\", "/");
      current = acc.get(name) ?? { lineHits: new Map(), fnFound: 0, fnHit: 0 };
      acc.set(name, current);
    } else if (!current) {
      continue;
    } else if (line.startsWith("DA:")) {
      const [lineNo, hits] = line.slice(3).split(",").map(Number);
      if (lineNo === undefined || hits === undefined || Number.isNaN(lineNo) || Number.isNaN(hits))
        continue;
      const prev = current.lineHits.get(lineNo) ?? 0;
      current.lineHits.set(lineNo, Math.max(prev, hits));
    } else if (line.startsWith("FNF:")) {
      current.fnFound = Math.max(current.fnFound, Number(line.slice(4)) || 0);
    } else if (line.startsWith("FNH:")) {
      current.fnHit = Math.max(current.fnHit, Number(line.slice(4)) || 0);
    } else if (line === "end_of_record") {
      current = null;
    }
  }
}

/** Compute aggregate coverage over every merged source file. */
export function summarize(acc: Map<string, FileCoverage>): CoverageSummary {
  let linesFound = 0;
  let linesHit = 0;
  let functionsFound = 0;
  let functionsHit = 0;

  for (const file of acc.values()) {
    for (const hits of file.lineHits.values()) {
      linesFound++;
      if (hits > 0) linesHit++;
    }
    functionsFound += file.fnFound;
    functionsHit += file.fnHit;
  }

  return {
    linesFound,
    linesHit,
    functionsFound,
    functionsHit,
    lines: linesFound === 0 ? 100 : round1((linesHit / linesFound) * 100),
    functions: functionsFound === 0 ? 100 : round1((functionsHit / functionsFound) * 100),
  };
}

/** Merge every lcov file matching `globPattern` into one accumulator. */
export function mergeGlob(globPattern: string): Map<string, FileCoverage> {
  const acc = new Map<string, FileCoverage>();
  const glob = new Glob(globPattern);
  for (const path of glob.scanSync(".")) {
    parseLcovInto(acc, readFileSync(path, "utf8"));
  }
  return acc;
}

/** Merge every lcov file matching `globPattern` and summarise it. */
export function coverageFromGlob(globPattern: string): CoverageSummary {
  return summarize(mergeGlob(globPattern));
}

/** Test files, test helpers and type declarations: not source to be covered. */
export function isTestOrTooling(path: string): boolean {
  return (
    /\.test\.tsx?$/.test(path) || /(^|\/)(test|__tests__)\//.test(path) || path.endsWith(".d.ts")
  );
}

/**
 * Estimate the executable lines and functions of a file no test loaded, so it
 * can count as 0% covered. Types are stripped first (they are not executable),
 * then every remaining non-blank, non-comment line counts, and every `function`
 * or `=>` counts as a function. Checked against files bun did measure: lines are
 * within about 2% of bun's own count for `.ts` and about 12% over for `.tsx`,
 * and functions are over, so an estimate errs towards lower coverage.
 */
export function estimateExecutable(
  path: string,
  code: string
): { lines: number; functions: number } {
  const loader = path.endsWith(".tsx") ? "tsx" : "ts";
  const js = new Bun.Transpiler({ loader, trimUnusedImports: false }).transformSync(code);
  const lines = js
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.startsWith("//") && !l.startsWith("/*") && !l.startsWith("*"));
  return {
    lines: lines.length,
    functions: (js.match(/\bfunction\b|=>/g) ?? []).length,
  };
}

/**
 * Make merged coverage honest for one package: drop test files and helpers,
 * then add every source file under `packageDir` matching `sourceGlob` that no
 * test loaded, at 0%. Keys are package-relative (`src/foo.ts`), as bun writes
 * them.
 */
export function addUnloadedSources(
  acc: Map<string, FileCoverage>,
  packageDir: string,
  sourceGlob: string,
  readSource: (path: string) => string = (path) => readFileSync(path, "utf8")
): Map<string, FileCoverage> {
  for (const name of [...acc.keys()]) {
    if (isTestOrTooling(name)) acc.delete(name);
  }
  for (const raw of new Glob(sourceGlob).scanSync(packageDir)) {
    const name = raw.replaceAll("\\", "/");
    if (isTestOrTooling(name) || acc.has(name)) continue;
    const { lines, functions } = estimateExecutable(name, readSource(join(packageDir, raw)));
    if (lines === 0) continue;
    acc.set(name, {
      lineHits: new Map(Array.from({ length: lines }, (_, i) => [i + 1, 0])),
      fnFound: functions,
      fnHit: 0,
      unloaded: true,
    });
  }
  return acc;
}

export interface FileGap {
  file: string;
  linesFound: number;
  linesHit: number;
  linesUncovered: number;
  lines: number;
  functions: number;
}

/** Per-file coverage, sorted by most uncovered lines first (biggest wins). */
export function fileGaps(acc: Map<string, FileCoverage>): FileGap[] {
  const gaps: FileGap[] = [];
  for (const [file, cov] of acc) {
    let lf = 0;
    let lh = 0;
    for (const hits of cov.lineHits.values()) {
      lf++;
      if (hits > 0) lh++;
    }
    gaps.push({
      file,
      linesFound: lf,
      linesHit: lh,
      linesUncovered: lf - lh,
      lines: lf === 0 ? 100 : round1((lh / lf) * 100),
      functions: cov.fnFound === 0 ? 100 : round1((cov.fnHit / cov.fnFound) * 100),
    });
  }
  return gaps.sort((a, b) => b.linesUncovered - a.linesUncovered);
}
