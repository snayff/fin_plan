import { describe, expect, it } from "bun:test";
import {
  allocatePence,
  committedTotal,
  computeSurplus,
  splitMonthly,
  sumMonthly,
} from "./waterfall-totals";

const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;

describe("allocatePence (largest remainder)", () => {
  it("3 × £33.333… shows as parts that add up to £100.00", () => {
    const third = 100 / 3;
    const parts = allocatePence([third, third, third]);
    expect(parts).toEqual([33.34, 33.33, 33.33]);
    expect(sum(parts)).toBe(100);
  });

  it("gives the leftover pence to the largest remainders, not the first values", () => {
    // Remainders (in pence): .2, .9, .5 — two pence left over go to the 2nd and 3rd.
    expect(allocatePence([1.002, 1.009, 1.005])).toEqual([1, 1.01, 1.01]);
  });

  it("breaks ties by input order", () => {
    const parts = allocatePence([0.005, 0.005, 0.005, 0.005]);
    expect(parts).toEqual([0.01, 0.01, 0, 0]);
    expect(allocatePence([...[0.005, 0.005, 0.005, 0.005]].reverse())).toEqual(parts);
  });

  it("handles negative values: parts still add up to the rounded total", () => {
    const third = -100 / 3;
    const parts = allocatePence([third, third, third]);
    expect(sum(parts)).toBe(-100);
    expect(parts).toEqual([-33.33, -33.33, -33.34]);
  });

  it("handles a mix of signs", () => {
    const parts = allocatePence([10.005, -2.333, 5.111]);
    expect(sum(parts)).toBe(12.78);
  });

  it("leaves whole-penny values alone, including float-noisy ones", () => {
    expect(allocatePence([33.33, 0.1, 0.2, 19.99])).toEqual([33.33, 0.1, 0.2, 19.99]);
  });

  it("splits a given total, for parts of a part (nested levels stay consistent)", () => {
    // A type total of 33.34 (its share of a bigger total) over two sources of 16.6666…
    const half = 100 / 6;
    expect(allocatePence([half, half], 33.34)).toEqual([16.67, 16.67]);
    expect(allocatePence([half, half], 33.32)).toEqual([16.66, 16.66]);
    expect(allocatePence([0.004, 0.004], 0.03)).toEqual([0.02, 0.01]);
  });

  it("returns [] for no values and never returns -0", () => {
    expect(allocatePence([])).toEqual([]);
    expect(Object.is(allocatePence([-0.001])[0], 0)).toBe(true);
  });
});

describe("splitMonthly", () => {
  it("3 × £10 weekly: total £130.00 and the parts add up to it", () => {
    const items = [{ amount: 10 }, { amount: 10 }, { amount: 10 }];
    const { total, parts } = splitMonthly(
      items.map((i) => [i]),
      () => "weekly"
    );
    expect(total).toBe(130);
    expect(parts).toEqual([43.34, 43.33, 43.33]);
    expect(sum(parts)).toBe(total);
    expect(total).toBe(sumMonthly(items, () => "weekly"));
  });

  it("splits by group: each group's share of the total", () => {
    const a = { amount: 100 / 3 };
    const { total, parts } = splitMonthly([[a, a], [a], []], () => "monthly");
    expect(total).toBe(100);
    expect(parts).toEqual([66.67, 33.33, 0]);
  });
});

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
    expect(sumMonthly([{ amount: 100 }], () => "yearly")).toBe(8.33);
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
