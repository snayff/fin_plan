import { describe, it, expect } from "bun:test";
import { getAvatarColor, getInitials, getLogoUrl } from "./avatar";

describe("getInitials", () => {
  it("takes the first letter of a single name", () => {
    expect(getInitials("jane")).toBe("J");
  });

  it("takes the first and last words' initials, ignoring extra spaces", () => {
    expect(getInitials("  Jane  Q  Smith ")).toBe("JS");
  });
});

describe("getAvatarColor", () => {
  it("is stable for a name and differs between names", () => {
    expect(getAvatarColor("Jane Smith")).toBe(getAvatarColor("Jane Smith"));
    const colours = new Set(
      ["Jane Smith", "Example Bank", "Energy Co", "Smith household"].map(getAvatarColor)
    );
    expect(colours.size).toBeGreaterThan(1);
  });
});

describe("getLogoUrl", () => {
  it("returns undefined for a key the library doesn't hold", () => {
    expect(getLogoUrl("unknown-bank")).toBeUndefined();
  });
});
