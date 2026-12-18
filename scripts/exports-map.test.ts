import { describe, expect, test } from "bun:test";
import { exportNames } from "./exports-map";

describe("exportNames", () => {
  test("finds declarations, re-exports and aliases, and skips non-exports", () => {
    const source = [
      "export const a = 1;",
      "export async function b() {}",
      "export default class C {}",
      "export type D = string;",
      "export interface E {}",
      "export { f, g as h, type I };",
      "const notExported = 2;",
      "  export const indented = 3;",
    ].join("\n");
    expect(exportNames(source)).toEqual(["a", "b", "C", "D", "E", "f", "h", "I"]);
  });
});
