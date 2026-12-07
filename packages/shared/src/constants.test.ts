import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Pages that only need a limit or a label import them from here, so this
// module must not pull zod (or any schema module) in at runtime.
describe("constants module", () => {
  const source = readFileSync(join(import.meta.dir, "constants.ts"), "utf-8");

  it("has only type imports", () => {
    const valueImports = source
      .split("\n")
      .filter((line) => /^import\s/.test(line) && !/^import type\s/.test(line));
    expect(valueImports).toEqual([]);
  });
});
