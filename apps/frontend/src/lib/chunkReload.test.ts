import { describe, it, expect, mock } from "bun:test";
import { reloadOnceForStaleChunk } from "./chunkReload";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("reloadOnceForStaleChunk", () => {
  it("reloads on the first stale-chunk failure", () => {
    const reload = mock(() => {});
    expect(reloadOnceForStaleChunk(memoryStorage(), reload, 1_000_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload again within a minute, so a missing chunk can't loop", () => {
    const storage = memoryStorage();
    const reload = mock(() => {});
    reloadOnceForStaleChunk(storage, reload, 1_000_000);
    expect(reloadOnceForStaleChunk(storage, reload, 1_030_000)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("reloads again once a minute has passed (a later deploy)", () => {
    const storage = memoryStorage();
    const reload = mock(() => {});
    reloadOnceForStaleChunk(storage, reload, 1_000_000);
    expect(reloadOnceForStaleChunk(storage, reload, 1_061_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
