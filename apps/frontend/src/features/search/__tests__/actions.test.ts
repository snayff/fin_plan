import { describe, it, expect } from "bun:test";
import { NAV_ACTIONS, CREATE_ACTIONS, ALL_ACTIONS, isDesktopOnlyRoute } from "../actions";

describe("action registry", () => {
  // No hard-coded counts: destinations.test.tsx opens every create action's
  // page and fails if one isn't wired, which is what the counts stood in for.
  it.each([
    ["nav", NAV_ACTIONS, false],
    ["create", CREATE_ACTIONS, true],
  ] as const)("every %s action has a route (and an addParam only if create)", (kind, list, add) => {
    for (const a of list) {
      expect(a.kind).toBe(kind);
      expect(a.route).toMatch(/^\//);
      if (add) expect(a.addParam).toBeTruthy();
      else expect(a.addParam).toBeUndefined();
    }
  });

  it("ids are unique", () => {
    const ids = ALL_ACTIONS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("desktop-only flags", () => {
  // A create action that lands on a page which soft-blocks on mobile must be
  // badged like that page's nav action, or mobile users tap into a dead end.
  it("every action routing to a desktop-only page is flagged desktopOnly", () => {
    for (const a of ALL_ACTIONS) {
      expect({ id: a.id, desktopOnly: a.desktopOnly === true }).toEqual({
        id: a.id,
        desktopOnly: isDesktopOnlyRoute(a.route),
      });
    }
  });

  // Household Settings has its own mobile layout (list → section drill-down),
  // so search must not badge it as desktop-only.
  it.each([
    ["/gifts", true],
    ["/assets", false],
    ["/settings/household", false],
  ])("isDesktopOnlyRoute(%s) is %p", (route, expected) => {
    expect(isDesktopOnlyRoute(route)).toBe(expected);
  });
});
