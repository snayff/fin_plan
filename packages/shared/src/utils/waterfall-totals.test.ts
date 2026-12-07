import { describe, expect, it } from "bun:test";
import { committedTotal, computeSurplus, sumMonthly } from "./waterfall-totals";

describe("sumMonthly", () => {
  it("rounds once: three £10 weekly items total £130.00, not £129.99", () => {
    const items = [{ amount: 10 }, { amount: 10 }, { amount: 10 }];
    expect(sumMonthly(items, () => "weekly")).toBe(130);
  });

  it("converts each item by its own frequency", () => {
    const items = [
      { amount: 100, freq: "monthly" as const },
      { amount: 1200, freq: "yearly" as const },
      { amount: 300, freq: "quarterly" as const },
      { amount: 500, freq: "one_off" as const },
    ];
    expect(sumMonthly(items, (i) => i.freq)).toBe(300);
  });

  it("returns 0 for no items", () => {
    expect(sumMonthly([], () => "monthly")).toBe(0);
  });

  it("rounds the sum to whole pence", () => {
    expect(sumMonthly([{ amount: 100 }], () => "annual")).toBe(8.33);
  });
});

describe("committedTotal", () => {
  it("adds the monthly total and the non-monthly average without float noise", () => {
    expect(committedTotal({ monthlyTotal: 0.1, monthlyAvg12: 0.2 })).toBe(0.3);
  });
});

describe("computeSurplus", () => {
  it("is what is left after committed and discretionary", () => {
    expect(computeSurplus({ income: 3000, committed: 950.5, discretionary: 449.5 })).toEqual({
      amount: 1600,
      percentOfIncome: 53.33,
    });
  });

  it("can be negative", () => {
    expect(computeSurplus({ income: 1000, committed: 900, discretionary: 200 })).toEqual({
      amount: -100,
      percentOfIncome: -10,
    });
  });

  it("reports 0% when there is no income", () => {
    expect(computeSurplus({ income: 0, committed: 50, discretionary: 0 })).toEqual({
      amount: -50,
      percentOfIncome: 0,
    });
  });

  it("matches the parts: £2,050 income less a £130.00 weekly-bill total", () => {
    const committed = sumMonthly([{ amount: 10 }, { amount: 10 }, { amount: 10 }], () => "weekly");
    expect(computeSurplus({ income: 2050, committed, discretionary: 0 }).amount).toBe(1920);
  });
});
