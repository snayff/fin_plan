import { describe, it, expect, beforeEach } from "bun:test";
import { renderHook, act } from "@testing-library/react";
import { useSearchRecents, type RecentEntry } from "../useSearchRecents";

const entry = (id: string): RecentEntry => ({
  id,
  kind: "nav",
  label: `Entry ${id}`,
  subtitle: "x",
  route: "/x",
});

/** Push entries with the given ids, in order, and return the resulting list's ids. */
function pushAll(ids: string[], userId = "user-1") {
  const { result } = renderHook(() => useSearchRecents(userId));
  for (const id of ids) act(() => result.current.push(entry(id)));
  return result.current.list.map((e) => e.id);
}

describe("useSearchRecents", () => {
  beforeEach(() => localStorage.clear());

  it.each([
    ["returns empty list for a user with no recents", [], []],
    ["pushes entries to the top and caps at 3", ["a", "b", "c", "d"], ["d", "c", "b"]],
    ["dedupes by (kind,id) and moves existing entry to top", ["a", "b", "a"], ["a", "b"]],
  ])("%s", (_label, pushed, expected) => {
    expect(pushAll(pushed)).toEqual(expected);
  });

  it("keeps recents isolated per user", () => {
    pushAll(["a"], "user-1");
    expect(pushAll([], "user-2")).toEqual([]);
  });
});
