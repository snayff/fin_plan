import { describe, it, expect, beforeEach, mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));

const { cashflowService } = await import("./cashflow.service.js");

// The projection walks whole UTC days. Stored dates are not always midnight:
// an item created without an explicit start date gets a period starting at
// the moment of creation, and balances or disposals can carry a time too.
// These tests pin the first-day boundary and the output rounding.

function committed(id: string, spendType: string, dueDate: string) {
  return { id, name: id, spendType, dueDate: new Date(dueDate), householdId: "hh-1" };
}

function period(
  itemType: string,
  itemId: string,
  startDate: string,
  amount: number,
  endDate: string | null = null
) {
  return {
    itemType,
    itemId,
    startDate: new Date(startDate),
    endDate: endDate ? new Date(endDate) : null,
    amount,
    dueDate: null,
  };
}

function linkedAccount(value: number, date: string) {
  return {
    id: "acc-1",
    type: "Current",
    isCashflowLinked: true,
    disposedAt: null,
    balances: [{ value, date: new Date(date), createdAt: new Date(date) }],
  };
}

beforeEach(() => {
  resetPrismaMocks();
  prismaMock.account.findMany.mockResolvedValue([]);
  prismaMock.incomeSource.findMany.mockResolvedValue([]);
  prismaMock.committedItem.findMany.mockResolvedValue([]);
  prismaMock.discretionaryItem.findMany.mockResolvedValue([]);
  prismaMock.asset.findMany.mockResolvedValue([]);
  prismaMock.householdSettings.findUnique.mockResolvedValue(null);
  prismaMock.itemAmountPeriod.findMany.mockResolvedValue([]);
});

const MARCH_2025 = { startYear: 2025, startMonth: 3, monthCount: 1 };

describe("cashflow projection — first-day boundary", () => {
  it("counts a payment due on the day its period starts, when the start has a time of day", async () => {
    prismaMock.committedItem.findMany.mockResolvedValue([
      committed("rent", "monthly", "2025-03-10"),
    ] as any);
    // Created at 14:30 on the due day (the routes default startDate to now).
    prismaMock.itemAmountPeriod.findMany.mockResolvedValue([
      period("committed_item", "rent", "2025-03-10T14:30:00.000Z", 100),
    ] as any);

    const result = await cashflowService.getProjection("hh-1", MARCH_2025);

    expect(result.months[0]!.netChange).toBe(-100);
  });

  it("keeps later events in the month when an earlier event date carries a time", async () => {
    prismaMock.incomeSource.findMany.mockResolvedValue([
      {
        id: "pay",
        name: "pay",
        frequency: "weekly",
        dueDate: new Date("2025-03-03"),
        householdId: "hh-1",
      },
    ] as any);
    prismaMock.committedItem.findMany.mockResolvedValue([
      committed("bill", "monthly", "2025-03-20"),
    ] as any);
    prismaMock.itemAmountPeriod.findMany.mockResolvedValue([
      // Weekly pay whose period started mid-morning on Wednesday 5 March and
      // sets the payment day, so occurrences are stepped from that start.
      {
        ...period("income_source", "pay", "2025-03-05T09:00:00.000Z", 50),
        dueDate: new Date("2025-03-03"),
      },
      period("committed_item", "bill", "2025-01-01", 100),
    ] as any);

    const result = await cashflowService.getProjection("hh-1", MARCH_2025);
    // Mondays 10, 17, 24, 31 March pay 50 each; the bill on the 20th is 100.
    expect(result.months[0]!.netChange).toBe(100);
  });

  it("matches a one-off whose due date carries a time to its day", async () => {
    prismaMock.discretionaryItem.findMany.mockResolvedValue([
      {
        id: "trip",
        name: "trip",
        spendType: "one_off",
        dueDate: new Date("2025-03-15T12:00:00.000Z"),
        householdId: "hh-1",
      },
    ] as any);
    prismaMock.itemAmountPeriod.findMany.mockResolvedValue([
      period("discretionary_item", "trip", "2025-03-15T12:00:00.000Z", 250),
    ] as any);

    const result = await cashflowService.getProjection("hh-1", MARCH_2025);

    expect(result.months[0]!.netChange).toBe(-250);
    expect(result.tightestDip.date).toBe("2025-03-15");
  });

  it("replays back from a balance recorded mid-day to the start of the month", async () => {
    prismaMock.account.findMany.mockResolvedValue([
      linkedAccount(1000, "2025-03-15T12:00:00.000Z"),
    ] as any);
    prismaMock.committedItem.findMany.mockResolvedValue([
      committed("bill", "monthly", "2025-03-10"),
    ] as any);
    prismaMock.itemAmountPeriod.findMany.mockResolvedValue([
      period("committed_item", "bill", "2025-01-01", 100),
    ] as any);

    const result = await cashflowService.getProjection("hh-1", MARCH_2025);

    // The bill on the 10th was paid before the balance was recorded on the
    // 15th, so the month opens 100 higher.
    expect(result.months[0]!.openingBalance).toBe(1100);
    expect(result.months[0]!.closingBalance).toBe(1000);
  });
});

describe("cashflow projection — rounding", () => {
  it("rounds halfway money values symmetrically with toGBP", async () => {
    // 0.125 and -10.125 are exact in binary, so these are true halfway cases.
    prismaMock.account.findMany.mockResolvedValue([linkedAccount(-10.125, "2025-03-01")] as any);
    prismaMock.committedItem.findMany.mockResolvedValue([
      committed("fee", "monthly", "2025-03-02"),
    ] as any);
    prismaMock.itemAmountPeriod.findMany.mockResolvedValue([
      period("committed_item", "fee", "2025-01-01", 0.25),
    ] as any);

    const result = await cashflowService.getProjection("hh-1", MARCH_2025);

    expect(result.latestKnownBalance).toBe(-10.13);
    expect(result.startingBalance).toBe(-10.13);
    expect(result.months[0]!.openingBalance).toBe(-10.13);
    // -10.125 - 0.25 = -10.375 → -10.38 (Math.round would give -10.37).
    expect(result.months[0]!.closingBalance).toBe(-10.38);
    expect(result.months[0]!.netChange).toBe(-0.25);
    expect(result.projectedEndBalance).toBe(-10.38);
    expect(result.tightestDip.value).toBe(-10.38);
  });

  it("rounds the month detail's amortised discretionary spend and daily trace", async () => {
    prismaMock.discretionaryItem.findMany.mockResolvedValue([
      { id: "food", name: "food", spendType: "monthly", dueDate: null, householdId: "hh-1" },
    ] as any);
    prismaMock.itemAmountPeriod.findMany.mockResolvedValue([
      period("discretionary_item", "food", "2020-01-01", 100),
    ] as any);
    const now = new Date();

    const detail = await cashflowService.getMonthDetail(
      "hh-1",
      now.getUTCFullYear(),
      now.getUTCMonth() + 1
    );

    const days = detail.dailyTrace.length;
    expect(detail.amortisedDailyDiscretionary).toBe(Math.round((100 / days) * 100) / 100);
    for (const point of detail.dailyTrace) {
      expect(Math.round(point.balance * 100) / 100).toBe(point.balance);
    }
  });
});
