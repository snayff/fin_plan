import { describe, it, expect, beforeEach, mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));

const {
  latestBalanceInclude,
  resolveGrowthRates,
  accountEffectiveRate,
  assetEffectiveRate,
  loadMonthlyContributions,
  DEFAULT_GROWTH_RATES,
} = await import("./holdings.js");
const { forecastService } = await import("./forecast.service.js");

beforeEach(() => resetPrismaMocks());

describe("latestBalanceInclude", () => {
  it("orders by date, then by entry time, so a same-day correction wins", () => {
    expect(latestBalanceInclude.balances).toEqual({
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 1,
    });
  });

  it("is the balance query the forecast uses for accounts and assets", async () => {
    prismaMock.account.findMany.mockResolvedValue([]);
    prismaMock.asset.findMany.mockResolvedValue([]);
    prismaMock.householdSettings.findUnique.mockResolvedValue(null);
    prismaMock.member.findMany.mockResolvedValue([]);
    prismaMock.incomeSource.findMany.mockResolvedValue([]);
    prismaMock.committedItem.findMany.mockResolvedValue([]);
    prismaMock.discretionaryItem.findMany.mockResolvedValue([]);
    prismaMock.itemAmountPeriod.findMany.mockResolvedValue([]);
    prismaMock.subcategory.findMany.mockResolvedValue([]);

    await forecastService.getProjections("hh-1", 10);

    const accountArgs = prismaMock.account.findMany.mock.calls[0]![0] as {
      include: { balances: unknown };
    };
    const assetArgs = prismaMock.asset.findMany.mock.calls[0]![0] as {
      include: { balances: unknown };
    };
    expect(accountArgs.include.balances).toEqual(latestBalanceInclude.balances);
    expect(assetArgs.include.balances).toEqual(latestBalanceInclude.balances);
  });
});

describe("growth rates", () => {
  it("resolveGrowthRates defaults a missing settings row and keeps set rates, even zero", () => {
    expect(resolveGrowthRates(null)).toEqual({ ...DEFAULT_GROWTH_RATES });
    expect(resolveGrowthRates({ savingsRatePct: 0, pensionRatePct: 9 })).toEqual({
      ...DEFAULT_GROWTH_RATES,
      savingsRatePct: 0,
      pensionRatePct: 9,
    });
  });

  const rates = {
    currentRatePct: 1,
    savingsRatePct: 2,
    investmentRatePct: 3,
    pensionRatePct: 4,
    inflationRatePct: 5,
  };

  // The account's own rate wins, even zero; else the household's rate for its type.
  it.each([
    [6, "Savings", 0.06],
    [0, "Savings", 0],
    [null, "Current", 0.01],
    [null, "Savings", 0.02],
    [null, "StocksAndShares", 0.03],
    [null, "Pension", 0.04],
    [null, "Other", 0],
  ] as const)("accountEffectiveRate(%p, %s) is %p", (growthRatePct, type, expected) => {
    expect(accountEffectiveRate({ growthRatePct, type }, rates)).toBe(expected);
  });

  it("assetEffectiveRate uses the asset's own rate, else 0", () => {
    expect(assetEffectiveRate({ growthRatePct: -15 })).toBe(-0.15);
    expect(assetEffectiveRate({ growthRatePct: null })).toBe(0);
  });
});

describe("loadMonthlyContributions", () => {
  it("sums each account's linked items as monthly amounts, in one query", async () => {
    prismaMock.itemAmountPeriod.findMany.mockResolvedValue([
      { itemId: "monthly-item", amount: 100 },
      { itemId: "yearly-item", amount: 1200 },
    ] as never);
    const now = new Date("2026-06-01T00:00:00Z");

    const byAccount = await loadMonthlyContributions(
      prismaMock as never,
      "hh-1",
      [
        {
          id: "acc-1",
          linkedItems: [
            { id: "monthly-item", spendType: "monthly" },
            { id: "yearly-item", spendType: "yearly" },
          ],
        },
        { id: "acc-2", linkedItems: [] },
      ],
      now
    );

    expect(byAccount.get("acc-1")).toBe(200);
    expect(byAccount.get("acc-2")).toBe(0);
    expect(prismaMock.itemAmountPeriod.findMany).toHaveBeenCalledTimes(1);
  });

  it("skips the query when no account has linked items", async () => {
    const byAccount = await loadMonthlyContributions(
      prismaMock as never,
      "hh-1",
      [{ id: "acc-1", linkedItems: [] }],
      new Date()
    );
    expect(byAccount.get("acc-1")).toBe(0);
    expect(prismaMock.itemAmountPeriod.findMany).not.toHaveBeenCalled();
  });
});
