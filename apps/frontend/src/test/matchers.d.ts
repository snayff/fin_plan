// Types for the matchers that src/test/setup.ts registers with expect.extend().
import type { TestingLibraryMatchers } from "@testing-library/jest-dom/matchers";
import type { expect } from "bun:test";

declare module "bun:test" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- declaration merging: the members come from the extended interface
  interface Matchers<T> extends TestingLibraryMatchers<
    ReturnType<typeof expect.stringContaining>,
    T
  > {}
}
