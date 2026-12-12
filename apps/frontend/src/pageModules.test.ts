import { describe, it, expect } from "bun:test";
import { pageForPath } from "./pageModules";

describe("pageForPath", () => {
  it("maps each routed URL to the page a first load renders", () => {
    expect(pageForPath("/")).toBe("overview");
    expect(pageForPath("/overview")).toBe("overview");
    expect(pageForPath("/overview/")).toBe("overview");
    expect(pageForPath("/login")).toBe("login");
    expect(pageForPath("/accept-invite/abc123")).toBe("acceptInvite");
    expect(pageForPath("/settings")).toBe("profileSettings");
    expect(pageForPath("/settings/household")).toBe("householdSettings");
    expect(pageForPath("/waterfall")).toBe("fullWaterfall");
  });

  it("returns null for unknown paths, so nothing is preloaded", () => {
    expect(pageForPath("/nope")).toBeNull();
    expect(pageForPath("/assets/index-abc.js")).toBeNull();
  });
});
