import { describe, it, expect } from "bun:test";
import { formatItemAmount } from "./formatAmount";
import type { Frequency } from "@finplan/shared";

describe("formatItemAmount", () => {
  it("monthly has no secondary line or label", () => {
    const r = formatItemAmount(350, "monthly", false);
    expect(r.primary).toContain("£");
    expect(r.secondary).toBeNull();
    expect(r.label).toBeNull();
  });

  it.each(["weekly", "quarterly", "yearly"] as Frequency[])(
    "%s shows a per-month secondary line and no label",
    (spendType) => {
      const r = formatItemAmount(1200, spendType, false);
      expect(r.primary).toContain("£");
      expect(r.secondary).toContain("/mo");
      expect(r.label).toBeNull();
    }
  );

  it("one_off shows a per-month secondary line and a One-off label", () => {
    const r = formatItemAmount(3200, "one_off", false);
    expect(r.secondary).toContain("/mo");
    expect(r.label).toBe("One-off");
  });

  it("honours showPence on every branch", () => {
    expect(formatItemAmount(350.5, "monthly", true).primary).toContain(".");
    expect(formatItemAmount(1200.5, "weekly", true).secondary).toContain("/mo");
    expect(formatItemAmount(3200.99, "one_off", true).secondary).toContain("/mo");
  });
});
