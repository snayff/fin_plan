import { describe, it, expect, vi } from "bun:test";
import { renderHook } from "@testing-library/react";
import { useSearchHotkey } from "../useSearchHotkey";

describe("useSearchHotkey", () => {
  it.each([
    ["Ctrl+K", { ctrlKey: true }, 1],
    ["Cmd+K", { metaKey: true }, 1],
    ["plain 'k'", {}, 0],
  ])("on %s calls the callback %i time(s)", (_label, mods, calls) => {
    const cb = vi.fn();
    renderHook(() => useSearchHotkey(cb));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ...mods }));
    expect(cb).toHaveBeenCalledTimes(calls);
  });
});
