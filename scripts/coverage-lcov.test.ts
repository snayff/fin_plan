import { describe, test, expect } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  addUnloadedSources,
  estimateExecutable,
  isTestOrTooling,
  parseLcovInto,
  summarize,
  type FileCoverage,
} from "./coverage-lcov";

function merge(...reports: string[]): Map<string, FileCoverage> {
  const acc = new Map<string, FileCoverage>();
  for (const r of reports) parseLcovInto(acc, r);
  return acc;
}

const fileA = [
  "TN:",
  "SF:src/a.ts",
  "FNF:2",
  "FNH:1",
  "DA:1,5",
  "DA:2,0",
  "DA:3,5",
  "LF:3",
  "LH:2",
  "end_of_record",
].join("\n");

describe("parseLcovInto / summarize", () => {
  test("computes exact line and function coverage for a single file", () => {
    const cov = summarize(merge(fileA));
    expect(cov.linesFound).toBe(3);
    expect(cov.linesHit).toBe(2);
    expect(cov.lines).toBe(66.7);
    expect(cov.functionsFound).toBe(2);
    expect(cov.functionsHit).toBe(1);
    expect(cov.functions).toBe(50);
  });

  test("unions line hits across runs — a line covered in ANY run counts as covered", () => {
    const run1 = ["SF:src/a.ts", "DA:1,1", "DA:2,0", "FNF:1", "FNH:0", "end_of_record"].join("\n");
    const run2 = ["SF:src/a.ts", "DA:1,0", "DA:2,3", "FNF:1", "FNH:1", "end_of_record"].join("\n");
    const cov = summarize(merge(run1, run2));
    // line 1 hit in run1, line 2 hit in run2 → both covered
    expect(cov.linesHit).toBe(2);
    expect(cov.linesFound).toBe(2);
    expect(cov.lines).toBe(100);
    // function hit count takes the best single run (1 of 1)
    expect(cov.functions).toBe(100);
  });

  test("aggregates across multiple distinct files (weighted by real line counts)", () => {
    const big = [
      "SF:src/big.ts",
      ...Array.from({ length: 100 }, (_, i) => `DA:${i + 1},${i < 90 ? 1 : 0}`),
      "FNF:10",
      "FNH:9",
      "end_of_record",
    ].join("\n");
    const tiny = ["SF:src/tiny.ts", "DA:1,0", "FNF:1", "FNH:0", "end_of_record"].join("\n");
    const cov = summarize(merge(big, tiny));
    // 90 of 101 lines covered — the tiny 0%-file barely moves the needle,
    // unlike a per-file mean which would average 89% and 0% into ~45%.
    expect(cov.linesFound).toBe(101);
    expect(cov.linesHit).toBe(90);
    expect(cov.lines).toBe(89.1);
  });

  test("empty coverage reports as 100% (nothing to cover)", () => {
    const cov = summarize(new Map());
    expect(cov.lines).toBe(100);
    expect(cov.functions).toBe(100);
  });
});

describe("Windows paths", () => {
  test("merges the Windows and POSIX paths of one file", () => {
    const win = [String.raw`SF:src\a.ts`, "DA:1,1", "DA:2,0", "end_of_record"].join("\n");
    const posix = ["SF:src/a.ts", "DA:1,0", "DA:2,1", "end_of_record"].join("\n");
    const acc = merge(win, posix);
    expect([...acc.keys()]).toEqual(["src/a.ts"]);
    expect(summarize(acc).lines).toBe(100);
  });
});

describe("isTestOrTooling", () => {
  test("treats tests, test helpers and declarations as not source", () => {
    expect(isTestOrTooling("src/a.test.ts")).toBe(true);
    expect(isTestOrTooling("src/components/A.test.tsx")).toBe(true);
    expect(isTestOrTooling("src/test/setup.ts")).toBe(true);
    expect(isTestOrTooling("src/utils/__tests__/helper.ts")).toBe(true);
    expect(isTestOrTooling("src/vite-env.d.ts")).toBe(true);
    expect(isTestOrTooling("src/services/testing-utils.ts")).toBe(false);
    expect(isTestOrTooling("src/app.ts")).toBe(false);
  });
});

describe("estimateExecutable", () => {
  test("counts code lines and functions, not types or comments", () => {
    const code = [
      "import type { Foo } from './foo';",
      "// a comment",
      "export interface Bar {",
      "  a: string;",
      "}",
      "export type Baz = string;",
      "export function add(a: number, b: number): number {",
      "  return a + b;",
      "}",
      "export const double = (n: number) => n * 2;",
    ].join("\n");
    const est = estimateExecutable("src/math.ts", code);
    expect(est.functions).toBe(2);
    // the function (3 lines) and the arrow: types, the type import and the comment drop out
    expect(est.lines).toBe(4);
  });

  test("a types-only file has nothing to cover", () => {
    expect(estimateExecutable("src/types.ts", "export interface A { a: string }").lines).toBe(0);
  });
});

describe("addUnloadedSources", () => {
  test("drops test files and adds unloaded source files at 0%", () => {
    const dir = mkdtempSync(join(tmpdir(), "cov-"));
    mkdirSync(join(dir, "src", "test"), { recursive: true });
    writeFileSync(join(dir, "src", "a.ts"), "export const a = 1;\n");
    writeFileSync(join(dir, "src", "never.ts"), "export function f() {\n  return 1;\n}\n");
    writeFileSync(join(dir, "src", "types.ts"), "export interface T { t: string }\n");
    writeFileSync(join(dir, "src", "a.test.ts"), "test('x', () => {});\n");
    writeFileSync(join(dir, "src", "test", "setup.ts"), "export const s = 1;\n");

    const acc = merge(
      ["SF:src/a.ts", "DA:1,1", "FNF:0", "FNH:0", "end_of_record"].join("\n"),
      ["SF:src/test/setup.ts", "DA:1,1", "end_of_record"].join("\n")
    );
    addUnloadedSources(acc, dir, "src/**/*.ts");
    rmSync(dir, { recursive: true, force: true });

    expect([...acc.keys()].sort()).toEqual(["src/a.ts", "src/never.ts"]);
    expect(acc.get("src/never.ts")?.unloaded).toBe(true);
    const cov = summarize(acc);
    expect(cov.linesHit).toBe(1);
    expect(cov.linesFound).toBe(4);
    expect(cov.functionsFound).toBe(1);
    expect(cov.functionsHit).toBe(0);
  });
});
