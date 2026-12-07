import { describe, test, expect } from "bun:test";
import { filterTestFiles, mapSourceToTestFiles, parseArgs } from "./isolated-test-runner";

describe("parseArgs", () => {
  test("reads the filter and flags", () => {
    expect(parseArgs(["auth", "--coverage"])).toEqual({
      coverage: true,
      watch: false,
      filter: "auth",
      jobs: undefined,
    });
  });

  test("reads --jobs", () => {
    expect(parseArgs(["--jobs=3"]).jobs).toBe(3);
  });

  test("rejects a --jobs that is not a positive whole number", () => {
    expect(() => parseArgs(["--jobs=0"])).toThrow();
    expect(() => parseArgs(["--jobs=two"])).toThrow();
  });
});

describe("filterTestFiles", () => {
  const all = ["auth/login.test.ts", "income/source.test.ts", "auth/refresh.test.ts"];

  test("returns all files when no filter", () => {
    expect(filterTestFiles(all, undefined)).toEqual(all);
  });

  test("filters by substring match", () => {
    expect(filterTestFiles(all, "auth")).toEqual(["auth/login.test.ts", "auth/refresh.test.ts"]);
  });

  test("returns empty when no match", () => {
    expect(filterTestFiles(all, "nope")).toEqual([]);
  });
});

describe("mapSourceToTestFiles", () => {
  const all = [
    "auth/auth.service.test.ts",
    "auth/refresh.test.ts",
    "income/source.service.test.ts",
    "components/Foo.test.tsx",
    "hooks/useBar.test.ts",
  ];

  test("maps a service file to its sibling .test.ts by filename heuristic", () => {
    expect(mapSourceToTestFiles("src/auth/auth.service.ts", all)).toEqual([
      "auth/auth.service.test.ts",
    ]);
  });

  test("maps a component to its .test.tsx sibling", () => {
    expect(mapSourceToTestFiles("src/components/Foo.tsx", all)).toEqual([
      "components/Foo.test.tsx",
    ]);
  });

  test("maps a .tsx hook to a .test.ts sibling", () => {
    expect(mapSourceToTestFiles("src/hooks/useBar.tsx", all)).toEqual(["hooks/useBar.test.ts"]);
  });

  test("returns the test file itself when given a test file", () => {
    expect(mapSourceToTestFiles("src/auth/refresh.test.ts", all)).toEqual(["auth/refresh.test.ts"]);
    expect(mapSourceToTestFiles("src/components/Foo.test.tsx", all)).toEqual([
      "components/Foo.test.tsx",
    ]);
  });

  test("falls back to all matching the filter when no filename match", () => {
    expect(mapSourceToTestFiles("src/auth/unrelated-helper.ts", all, "auth")).toEqual([
      "auth/auth.service.test.ts",
      "auth/refresh.test.ts",
    ]);
  });

  test("returns empty when no match and no filter", () => {
    expect(mapSourceToTestFiles("src/unrelated/foo.ts", all)).toEqual([]);
  });
});
