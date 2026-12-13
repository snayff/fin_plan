import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { act } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { renderHookWithProviders } from "@/test/helpers/render";
import { useUrlSelection } from "./useUrlSelection";

const originalMatchMedia = window.matchMedia;

type Options = Parameters<typeof useUrlSelection>[0];
const render = (options: Options, path = "/foo") =>
  renderHookWithProviders(() => ({ sel: useUrlSelection(options), location: useLocation() }), {
    initialEntries: [path],
  });

describe("useUrlSelection", () => {
  beforeEach(() => {
    // Desktop viewport (useIsMobile → false).
    window.matchMedia = ((media: string) => ({
      matches: false,
      media,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  test.each([
    ["reads value from URL on mount", "/foo?subcategory=abc", "abc"],
    ["returns null when param is absent", "/foo", null],
  ])("%s", (_name, path, expected) => {
    expect(render({ param: "subcategory" }, path).result.current.sel[0]).toBe(expected);
  });

  test("setValue updates the URL", () => {
    const { result } = render({ param: "type" });
    act(() => result.current.sel[1]("Property"));
    expect(result.current.sel[0]).toBe("Property");
  });

  test("clear removes the param", () => {
    const { result } = render({ param: "subcategory" }, "/foo?subcategory=abc");
    act(() => result.current.sel[2]());
    expect(result.current.sel[0]).toBeNull();
  });

  test("coexists with other URL params (does not clobber)", () => {
    const { result } = render({ param: "subcategory" }, "/foo?add=1&focus=xyz");
    act(() => result.current.sel[1]("abc"));
    const search = result.current.location.search;
    expect(search).toContain("add=1");
    expect(search).toContain("focus=xyz");
    expect(search).toContain("subcategory=abc");
  });

  test.each([
    ["invalid value clears silently when validate fails", "Bogus", null],
    ["valid value is preserved when validate passes", "Property", "Property"],
  ])("%s", async (_name, value, expected) => {
    const validate = (v: string) => v === "Property";
    const { result } = render({ param: "type", validate }, `/foo?type=${value}`);
    // initial render reads the URL value before the effect runs to clear it
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.sel[0]).toBe(expected);
  });
});
