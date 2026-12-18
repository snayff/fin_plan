import { describe, expect, it } from "bun:test";
import { formatCurrency, countLabel } from "@/utils/format";
import { longMemberName, manyRows, worstCaseAmounts, worstCaseCounts } from "./worstCase";

describe("worst-case values", () => {
  it("formats every worst-case amount whole, with every digit group", () => {
    expect(formatCurrency(worstCaseAmounts.veryLarge, true)).toBe("£1,234,567,890.99");
    expect(formatCurrency(worstCaseAmounts.large, false)).toBe("£98,765,432");
    expect(formatCurrency(worstCaseAmounts.negative, true)).toBe("-£1,234.56");
    expect(formatCurrency(worstCaseAmounts.penny, true)).toBe("£0.01");
    expect(formatCurrency(worstCaseAmounts.zero, false)).toBe("£0");
  });

  it("hides float residue in a formatted sum", () => {
    expect(worstCaseAmounts.floatResidue).not.toBe(0.3);
    expect(formatCurrency(worstCaseAmounts.floatResidue, true)).toBe("£0.30");
  });

  it("covers the singular and plural count wordings", () => {
    expect(worstCaseCounts.map((n) => countLabel(n, "item"))).toEqual([
      "0 items",
      "1 item",
      "2 items",
      "250 items",
    ]);
  });

  it("builds many rows and a name long enough to overflow", () => {
    expect(manyRows(250, (i) => i)).toHaveLength(250);
    expect(longMemberName.length).toBeGreaterThan(40);
  });
});
