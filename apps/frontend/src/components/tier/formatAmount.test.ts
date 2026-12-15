import { describe, it, expect } from "bun:test";
import { FREQUENCY_LABELS, type Frequency } from "@finplan/shared";
import { formatItemAmount, formatTwoLineAmount } from "./formatAmount";

describe("formatTwoLineAmount", () => {
  // yearly 1000 / 12 = 83.33: whole pounds rounds to 83; with pence toGBP keeps 83.33.
  it.each([
    [350, "monthly", false, "£350/mo", "£4,200/yr"],
    [840, "yearly", false, "£70/mo", "£840/yr"],
    [1000, "yearly", false, "£83/mo", "£1,000/yr"],
    [3200, "one_off", false, "£3,200", null],
    [350.5, "monthly", true, "£350.50/mo", "£4,206.00/yr"],
    [1000, "yearly", true, "£83.33/mo", "£1,000.00/yr"],
    [3200.99, "one_off", true, "£3,200.99", null],
  ] as const)("%d %s (pence %p) → %s / %s", (amount, freq, pence, monthly, yearly) => {
    const result = formatTwoLineAmount(amount, freq, pence);
    expect(result.monthly).toEqual({ value: monthly, bright: true });
    if (yearly === null) expect(result.yearly).toBeNull();
    else expect(result.yearly).toEqual({ value: yearly, bright: false });
  });
});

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

describe("FREQUENCY_LABELS", () => {
  it("provides human-readable labels", () => {
    expect(FREQUENCY_LABELS).toMatchObject({
      monthly: "Monthly",
      yearly: "Yearly",
      one_off: "One-off",
    });
  });
});
