import { describe, it, expect } from "bun:test";
import { DEFAULT_POOL_MAX, DEFAULT_POOL_TIMEOUT_MS, poolSettings } from "./db-pool";

describe("poolSettings", () => {
  it("uses safe defaults when nothing is set", () => {
    expect(poolSettings({})).toEqual({
      max: DEFAULT_POOL_MAX,
      connectionTimeoutMillis: DEFAULT_POOL_TIMEOUT_MS,
    });
  });

  it("treats empty values as unset", () => {
    expect(poolSettings({ DATABASE_POOL_MAX: "", DATABASE_POOL_TIMEOUT_MS: " " })).toEqual({
      max: DEFAULT_POOL_MAX,
      connectionTimeoutMillis: DEFAULT_POOL_TIMEOUT_MS,
    });
  });

  it("reads both settings from the environment", () => {
    expect(poolSettings({ DATABASE_POOL_MAX: "25", DATABASE_POOL_TIMEOUT_MS: "5000" })).toEqual({
      max: 25,
      connectionTimeoutMillis: 5000,
    });
  });

  it.each(["0", "-1", "2.5", "ten"])("rejects %p", (bad) => {
    expect(() => poolSettings({ DATABASE_POOL_MAX: bad })).toThrow(/DATABASE_POOL_MAX/);
    expect(() => poolSettings({ DATABASE_POOL_TIMEOUT_MS: bad })).toThrow(
      /DATABASE_POOL_TIMEOUT_MS/
    );
  });
});
