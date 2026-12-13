import { describe, it, expect, beforeEach, mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

const waterfallServiceMock = {
  getWaterfallSummary: mock(() => Promise.resolve({ surplus: { amount: 1000 } })),
};

mock.module("../config/database.js", () => ({ prisma: prismaMock }));
mock.module("./waterfall.service.js", () => ({ waterfallService: waterfallServiceMock }));

const {
  forecastService,
  computeDisposalProceeds,
  __test__: forecastTest,
} = await import("./forecast.service.js");

type AccountType = "Current" | "Savings" | "Pension" | "StocksAndShares" | "Other";

/** An account with a latest balance; its monthly contribution comes from linkedItems + periods. */
function account(
  type: AccountType,
  balance: number,
  o: { id?: string; growthRatePct?: number | null; memberId?: string; contribItem?: string } = {}
) {
  return {
    id: o.id ?? "acc-1",
    householdId: "hh-1",
    type,
    growthRatePct: o.growthRatePct ?? null,
    memberId: o.memberId ?? null,
    linkedItems: o.contribItem ? [{ id: o.contribItem, spendType: "monthly" }] : [],
    balances: [{ value: balance, date: new Date("2026-01-01") }],
  };
}

function asset(type: "Property" | "Vehicle" | "Other", balance: number, growthRatePct = 0) {
  return {
    id: "asset-1",
    householdId: "hh-1",
    type,
    growthRatePct,
    balances: [{ value: balance, date: new Date("2026-01-01") }],
  };
}

/** A monthly contribution of `amount` for the linked item `itemId`. */
const contrib = (itemId: string, amount: number) => ({
  id: `p-${itemId}`,
  itemType: "discretionary_item",
  itemId,
  startDate: new Date("2026-01-01"),
  endDate: null,
  amount,
  createdAt: new Date(),
});

const member = (id: string, name: string, retirementYear: number | null) => ({
  id,
  householdId: "hh-1",
  userId: `user-${id}`,
  retirementYear,
  user: { id: `user-${id}`, name },
});

const defaultSettings = {
  currentRatePct: 0,
  savingsRatePct: 4,
  investmentRatePct: 7,
  pensionRatePct: 6,
  inflationRatePct: 2.5,
};

interface Setup {
  accounts?: readonly object[];
  assets?: readonly object[];
  settings?: object | null;
  members?: readonly object[];
  periods?: readonly object[];
  surplus?: number;
}

function setup(s: Setup) {
  prismaMock.account.findMany.mockResolvedValue((s.accounts ?? []) as any);
  prismaMock.asset.findMany.mockResolvedValue((s.assets ?? []) as any);
  prismaMock.householdSettings.findUnique.mockResolvedValue(
    (s.settings === undefined ? defaultSettings : s.settings) as any
  );
  prismaMock.member.findMany.mockResolvedValue((s.members ?? []) as any);
  prismaMock.itemAmountPeriod.findMany.mockResolvedValue((s.periods ?? []) as any);
  if (s.surplus !== undefined)
    waterfallServiceMock.getWaterfallSummary.mockResolvedValue({
      surplus: { amount: s.surplus },
    } as any);
}

const project = (s: Setup, years: Parameters<typeof forecastService.getProjections>[1]) => {
  setup(s);
  return forecastService.getProjections("hh-1", years);
};

beforeEach(() => {
  resetPrismaMocks();
  waterfallServiceMock.getWaterfallSummary.mockResolvedValue({ surplus: { amount: 1000 } } as any);
});

describe("forecastService.getProjections — net worth", () => {
  it("year 0 net worth = sum of non-pension account balances + all asset balances", async () => {
    const result = await project(
      {
        accounts: [
          account("Savings", 10000),
          account("Pension", 50000, { id: "acc-2", memberId: "m-1" }),
          account("StocksAndShares", 5000, { id: "acc-3" }),
        ],
        assets: [asset("Property", 200000)],
        members: [member("m-1", "Alice", 2055)],
      },
      1
    );
    // Savings + S&S + Property = 215000; the pension is excluded.
    expect(result.netWorth[0]!.nominal).toBe(215000);
    expect(result.netWorth[0]!.real).toBe(215000);
  });

  // Year-1 nominal net worth under monthly compounding.
  it.each([
    {
      name: "account growth rate with monthly contributions",
      s: {
        accounts: [account("Savings", 10000, { contribItem: "item-c" })],
        periods: [contrib("item-c", 100)],
      },
      expected: 11630, // FV(10000, 100pm, 4%, 1y) ≈ 11629.66
    },
    {
      name: "asset growth rate (no contributions)",
      s: { assets: [asset("Property", 200000, 3)] },
      expected: 206083, // FV(200000, 0, 3%, 1y) ≈ 206083.19
    },
    {
      name: "depreciation (negative growthRatePct) on assets",
      s: { assets: [asset("Vehicle", 20000, -15)] },
      expected: 17198, // FV(20000, 0, -15%, 1y) ≈ 17197.89
    },
    {
      name: "currentRatePct as the default for Current accounts",
      s: {
        accounts: [account("Current", 5000)],
        settings: { ...defaultSettings, currentRatePct: 2 },
      },
      expected: 5101, // FV(5000, 0, 2%, 1y) ≈ 5100.92
    },
    {
      name: "a Current account's growthRatePct over currentRatePct",
      s: {
        accounts: [account("Current", 5000, { growthRatePct: 1 })],
        settings: { ...defaultSettings, currentRatePct: 2 },
      },
      expected: 5050,
    },
    {
      name: "independent default rates for Current and Savings",
      s: {
        accounts: [
          account("Current", 1000, { id: "c-1" }),
          account("Savings", 1000, { id: "s-1" }),
        ],
        settings: { ...defaultSettings, currentRatePct: 1, savingsRatePct: 5 },
      },
      expected: 2061, // ≈1010.05 + ≈1051.16
    },
    {
      name: "a per-account growthRatePct over the household default",
      s: { accounts: [account("Savings", 10000, { growthRatePct: 10 })] },
      expected: 11047, // FV(10000, 0, 10%, 1y) ≈ 11047.13
    },
    {
      name: "DEFAULT_SETTINGS when householdSettings is null",
      s: { accounts: [account("Savings", 10000)], settings: null },
      expected: 10407, // savingsRatePct 4: ≈ 10407.42
    },
  ])("applies $name", async ({ s, expected }) => {
    expect((await project(s, 1)).netWorth[1]!.nominal).toBe(expected);
  });

  it("real value deflates nominal by inflation", async () => {
    const result = await project(
      {
        accounts: [account("Savings", 10000, { growthRatePct: 0 })],
        settings: {
          ...defaultSettings,
          savingsRatePct: 0,
          investmentRatePct: 0,
          pensionRatePct: 0,
        },
      },
      1
    );
    // Nominal 10000 (no growth), real = 10000 / 1.025 ≈ 9756
    expect(result.netWorth[1]!.real).toBe(9756);
  });
});

describe("forecastService.getProjections — surplus and retirement", () => {
  it("year 0 surplus is 0, year N is monthlySurplus * 12 * N", async () => {
    const result = await project({ surplus: 500 }, 3);
    expect(result.surplus[0]!.cumulative).toBe(0);
    expect(result.surplus[1]!.cumulative).toBe(6000);
    expect(result.surplus[3]!.cumulative).toBe(18000);
  });

  it("pension series includes only pension accounts assigned to the member", async () => {
    const result = await project(
      {
        accounts: [
          account("Pension", 20000, { id: "p1", memberId: "m-1" }),
          account("Pension", 30000, { id: "p2", memberId: "m-2" }),
        ],
        members: [member("m-1", "Alice", 2055), member("m-2", "Bob", 2060)],
      },
      1
    );
    const pension = (id: string) =>
      result.retirement.find((m) => m.memberId === id)!.series[0]!.pension;
    expect(pension("m-1")).toBe(20000);
    expect(pension("m-2")).toBe(30000);
  });

  it("passes through null retirementYear", async () => {
    const result = await project({ members: [member("m-1", "Alice", null)] }, 1);
    expect(result.retirement[0]!.retirementYear).toBeNull();
  });

  it("returns all-zero series when no accounts or assets exist", async () => {
    const result = await project({ surplus: 0 }, 3);
    expect(result.netWorth.every((p) => p.nominal === 0)).toBe(true);
    expect(result.surplus.every((p) => p.cumulative === 0)).toBe(true);
    expect(result.retirement).toHaveLength(0);
  });
});

describe("forecastService.getProjections — monthlyContributionsByScope", () => {
  it.each([
    {
      name: "sums non-pension contributions into netWorth and pension into retirement",
      s: {
        accounts: [
          account("Savings", 5000, { id: "savings-1", contribItem: "item-sav" }),
          account("Pension", 20000, { id: "pension-1", contribItem: "item-pen", memberId: "m-1" }),
        ],
        members: [member("m-1", "Alice", null)],
        periods: [contrib("item-sav", 300), contrib("item-pen", 200)],
      },
      expected: { netWorth: 300, retirement: 200, savings: 300, stocksAndShares: 0 },
    },
    {
      name: "sums S&S contributions into the stocksAndShares scope only",
      s: {
        accounts: [
          account("StocksAndShares", 5000, { id: "ss-1", contribItem: "item-ss" }),
          account("Savings", 5000, { id: "sav-1", contribItem: "item-sav" }),
        ],
        periods: [contrib("item-ss", 150), contrib("item-sav", 75)],
      },
      expected: { netWorth: 225, retirement: 0, savings: 75, stocksAndShares: 150 },
    },
    {
      name: "returns zeroes when no linked items exist",
      s: { accounts: [account("Savings", 10000)] },
      expected: { netWorth: 0, retirement: 0, savings: 0, stocksAndShares: 0 },
    },
  ])("$name", async ({ s, expected }) => {
    expect((await project(s, 1)).monthlyContributionsByScope).toMatchObject(expected);
  });
});

describe("forecastService.getProjections — savings and S&S series", () => {
  it("year 0 balance equals current household savings, series length = horizon + 1", async () => {
    const result = await project(
      {
        accounts: [
          account("Savings", 7000, { id: "s-1" }),
          account("Savings", 3000, { id: "s-2" }),
          account("StocksAndShares", 5000, { id: "ss-1" }),
        ],
      },
      3
    );
    expect(result.savings).toHaveLength(4);
    expect(result.savings[0]!.balance).toBe(10000);
  });

  it("applies savingsRatePct growth and monthly contributions", async () => {
    const result = await project(
      {
        accounts: [account("Savings", 10000, { contribItem: "item-c" })],
        periods: [contrib("item-c", 100)],
      },
      1
    );
    // FV(10000, 100pm, 4%, 1y) ≈ 11629.66
    expect(result.savings[1]!.balance).toBe(11630);
  });

  it("all-zero series when no Savings accounts exist", async () => {
    const result = await project({ accounts: [account("Current", 5000)] }, 3);
    expect(result.savings.every((p) => p.balance === 0)).toBe(true);
  });

  it("year 0 balance equals current household S&S, uses investmentRatePct", async () => {
    const result = await project({ accounts: [account("StocksAndShares", 10000)] }, 1);
    expect(result.stocksAndShares[0]!.balance).toBe(10000);
    // investmentRatePct 7%: FV(10000, 0, 7%, 1y) ≈ 10722.90
    expect(result.stocksAndShares[1]!.balance).toBe(10723);
  });

  it("monthly compounding parity (#163): year-10 of £0 / £500pm / 6% ≈ £81,939.67", async () => {
    const result = await project(
      {
        accounts: [account("Savings", 0, { growthRatePct: 6, contribItem: "item-pm" })],
        periods: [contrib("item-pm", 500)],
      },
      10
    );
    // Matches the Help calculator's annuity FV.
    expect(result.savings[10]!.balance).toBe(81940);
  });
});

// ── Disposal ──────────────────────────────────────────────────────────────────

describe("forecastService.__test__.disposalYearOffset", () => {
  const { disposalYearOffset } = forecastTest;
  const now = new Date("2026-01-01");

  it.each([
    ["null when disposedAt is null", null, null],
    ["0 when the disposal date is in the past", new Date("2025-01-01"), 0],
    ["0 when the disposal date equals now", now, 0],
    ["2 for a date 2 years in the future", new Date("2028-01-01"), 2],
    ["1 (at least 1) for a near-future date", new Date("2026-06-01"), 1],
  ])("returns %s", (_label, disposedAt, expected) => {
    expect(disposalYearOffset(disposedAt, now)).toBe(expected);
  });
});

describe("forecastService.__test__.projectBalanceSeries — disposal cut-off", () => {
  const { projectBalanceSeries } = forecastTest;

  it("disposalYear=null → no proceeds, normal compounding series", () => {
    const { series, proceeds } = projectBalanceSeries(10000, 0, 0.05, 2, null);
    expect(proceeds).toBeNull();
    expect(series[0]).toBe(10000);
    // Monthly compounding at 5%: year 1 ≈ 10511.62, year 2 ≈ 11049.41
    expect(series[1]).toBeCloseTo(10511.62, 1);
    expect(series[2]).toBeCloseTo(11049.41, 1);
  });

  it("disposalYear=0 → all-zero series, no proceeds (already disposed)", () => {
    const { series, proceeds } = projectBalanceSeries(50000, 100, 0.05, 3, 0);
    expect(proceeds).toBeNull();
    expect(series).toEqual([0, 0, 0, 0]);
  });

  it("disposalYear=2 → series drops to 0 at year 2, proceeds captured", () => {
    const { series, proceeds } = projectBalanceSeries(10000, 0, 0.1, 3, 2);
    expect(series[0]).toBe(10000);
    expect(series[1]).toBeCloseTo(11047.13, 1);
    expect(series.slice(2)).toEqual([0, 0]);
    expect(proceeds!.yearOffset).toBe(2);
    expect(proceeds!.amount).toBeCloseTo(12203.91, 1); // FV(10000,0,10%,2y)
  });

  it("disposalYear=1 → series is [balance, 0], proceeds captured at year 1", () => {
    const { series, proceeds } = projectBalanceSeries(5000, 0, 0.0, 2, 1);
    expect(series.slice(0, 2)).toEqual([5000, 0]);
    expect(proceeds).toEqual({ yearOffset: 1, amount: 5000 }); // 0% growth
  });
});

describe("forecastService.getProjections — disposal integration", () => {
  it("asset with future disposal drops to 0 and adds proceeds to target account", async () => {
    // £100k property at 0% disposed at year 2 into a £0 Savings account at 0%.
    const now = new Date("2026-01-01");
    const result = await project(
      {
        accounts: [
          {
            ...account("Savings", 0, { id: "target-acc", growthRatePct: 0 }),
            disposedAt: null,
            disposalAccountId: null,
          },
        ],
        assets: [
          {
            ...asset("Property", 100000),
            id: "house-1",
            disposedAt: new Date("2028-01-01"),
            disposalAccountId: "target-acc",
            balances: [{ value: 100000, date: now }],
          },
        ],
        settings: { ...defaultSettings, savingsRatePct: 0 },
      },
      3
    );
    // Property until year 2, then the proceeds in savings: net worth stays £100k.
    expect(result.netWorth.map((p) => p.nominal)).toEqual([100000, 100000, 100000, 100000]);
  });

  it("asset with past disposal (disposalYear=0) contributes 0 from year 0", async () => {
    const result = await project(
      {
        assets: [
          {
            ...asset("Vehicle", 20000),
            id: "old-boat",
            disposedAt: new Date(Date.now() - 86400_000),
            disposalAccountId: "some-acc",
            balances: [{ value: 20000, date: new Date("2025-01-01") }],
          },
        ],
      },
      3
    );
    expect(result.netWorth.map((p) => p.nominal)).toEqual([0, 0, 0, 0]);
  });
});

describe("computeDisposalProceeds (#128)", () => {
  const now = new Date("2026-01-01");
  const proceeds = (o: {
    startBalanceDate?: Date | null;
    disposedAt: string;
    monthlyContribution?: number;
  }) =>
    computeDisposalProceeds({
      startBalance: 10000,
      startBalanceDate: o.startBalanceDate === undefined ? now : o.startBalanceDate,
      disposedAt: new Date(o.disposedAt),
      annualRate: 0.05,
      monthlyContribution: o.monthlyContribution ?? 200,
      now,
    });

  it("zero contributions → pure monthly-compounded growth", () => {
    // 365 days / 365.25 ≈ 0.99932 yr at 5% monthly compounding → ≈ 10511.26
    expect(proceeds({ disposedAt: "2027-01-01", monthlyContribution: 0 })!).toBeCloseTo(
      10511.26,
      1
    );
  });

  it("partial-year accrual (10k / 5% / £200pm / ~3 months)", () => {
    // forecast and cashflow share this helper → identical proceeds
    const v = proceeds({ disposedAt: "2026-04-02" })!;
    expect(v).toBeGreaterThan(10000 + 200 * 2);
    expect(v).toBeLessThan(10800);
  });

  it("past disposal (before now) yields the starting balance unchanged", () => {
    expect(proceeds({ startBalanceDate: new Date("2025-01-01"), disposedAt: "2025-06-01" })).toBe(
      10000
    );
  });

  it("null start balance date → null (cannot project from nothing)", () => {
    expect(proceeds({ startBalanceDate: null, disposedAt: "2027-01-01" })).toBeNull();
  });
});
