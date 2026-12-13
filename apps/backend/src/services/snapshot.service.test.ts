import { describe, it, expect, beforeEach, mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));

// Mock waterfallService so snapshot creation doesn't need DB for summary.
// The payload stores the summary as is (tests assert `incomeTotalMonthly` is
// present); the totals columns read income/committed/discretionary/surplus.
let mockSummary = {
  incomeTotalMonthly: 0,
  income: { total: 0 },
  committed: { monthlyTotal: 0, monthlyAvg12: 0 },
  discretionary: { total: 0 },
  surplus: { amount: 0 },
};
mock.module("./waterfall.service.js", () => ({
  waterfallService: { getWaterfallSummary: async () => mockSummary },
}));

let mockGrandTotal = 0;
mock.module("./assets.service.js", () => ({
  assetsService: {
    getSummary: async () => ({ assetTotals: {}, accountTotals: {}, grandTotal: mockGrandTotal }),
  },
}));

const { snapshotService } = await import("./snapshot.service.js");

type Totals = "income" | "committed" | "discretionary" | "surplus" | "assetsTotal";

/** A stored auto-snapshot as the sparkline query selects it: totals columns only. */
function stored(createdAt: string, totals: Partial<Record<Totals, number>> = {}) {
  return {
    createdAt: new Date(createdAt),
    income: null,
    committed: null,
    discretionary: null,
    surplus: null,
    assetsTotal: null,
    ...totals,
  };
}

beforeEach(() => {
  resetPrismaMocks();
  mockGrandTotal = 0;
  mockSummary = {
    incomeTotalMonthly: 0,
    income: { total: 0 },
    committed: { monthlyTotal: 0, monthlyAvg12: 0 },
    discretionary: { total: 0 },
    surplus: { amount: 0 },
  };
});

const SUMMARY = {
  incomeTotalMonthly: 4000,
  income: { total: 4000 },
  committed: { monthlyTotal: 1200, monthlyAvg12: 100 },
  discretionary: { total: 500 },
  surplus: { amount: 2200 },
};

/** The one createMany a snapshot write makes, for the given name and SUMMARY. */
const snapshotWrite = (name: string, extra: object = {}) => ({
  data: [
    expect.objectContaining({
      householdId: "hh-1",
      name,
      isAuto: true,
      income: 4000,
      committed: 1300,
      discretionary: 500,
      surplus: 2200,
      assetsTotal: 50000,
      data: expect.objectContaining({ assetsTotal: 50000, surplus: { amount: 2200 } }),
      ...extra,
    }),
  ],
  // Two first loads can race on the unique name.
  skipDuplicates: true,
});

describe("snapshotService.ensureBaselineSnapshot", () => {
  it("writes auto:init, totals in their own columns from the payload's figures, when none exist", async () => {
    mockSummary = SUMMARY;
    mockGrandTotal = 50000;
    prismaMock.snapshot.count.mockResolvedValue(0);

    await snapshotService.ensureBaselineSnapshot("hh-1");

    expect(prismaMock.snapshot.createMany).toHaveBeenCalledWith(snapshotWrite("auto:init"));
  });

  it("does nothing when auto-snapshots already exist", async () => {
    prismaMock.snapshot.count.mockResolvedValue(2);

    await snapshotService.ensureBaselineSnapshot("hh-1");

    expect(prismaMock.snapshot.createMany).not.toHaveBeenCalled();
  });
});

describe("snapshotService.getFinancialSummary", () => {
  it("reads only the totals columns of a bounded window, most recent first", async () => {
    prismaMock.snapshot.findMany.mockResolvedValue([]);

    await snapshotService.getFinancialSummary("hh-1");

    expect(prismaMock.snapshot.findMany).toHaveBeenCalledWith({
      where: { householdId: "hh-1", isAuto: true },
      orderBy: { createdAt: "desc" },
      take: expect.any(Number),
      select: {
        createdAt: true,
        income: true,
        committed: true,
        discretionary: true,
        surplus: true,
        assetsTotal: true,
      },
    });
    expect(prismaMock.snapshot.findMany.mock.calls[0]![0]!.take).toBeGreaterThan(0);
  });

  it("builds sparklines oldest first and skips totals an old snapshot did not record", async () => {
    prismaMock.snapshot.findMany.mockResolvedValue([
      stored("2026-03-01T00:00:00Z", { income: 3000 }),
      stored("2026-02-01T00:00:00Z", { income: 2000, assetsTotal: 200 }),
      stored("2026-01-01T00:00:00Z", { income: 1000, assetsTotal: 100 }),
    ]);

    const result = await snapshotService.getFinancialSummary("hh-1");

    // Snapshot points come first, oldest-first; the live point is appended last.
    expect(result.sparklines.income.slice(0, 3)).toEqual([
      { date: "2026-01-01", value: 1000 },
      { date: "2026-02-01", value: 2000 },
      { date: "2026-03-01", value: 3000 },
    ]);
    // grandTotal 0 → netWorth null → no live point appended.
    expect(result.sparklines.netWorth).toEqual([
      { date: "2026-01-01", value: 100 },
      { date: "2026-02-01", value: 200 },
    ]);
  });

  it("ends each sparkline on the live headline value when snapshots are stale", async () => {
    // A change that wrote no snapshot (an asset or gift edit, say) still shows
    // at once: today's point is the live figure.
    mockGrandTotal = 12345.67;
    prismaMock.snapshot.findMany.mockResolvedValue([
      stored("2026-08-01T00:00:00Z", { assetsTotal: 20000 }),
    ]);

    const result = await snapshotService.getFinancialSummary("hh-1");

    expect(result.current.netWorth).toBe(12345.67);
    expect(result.sparklines.netWorth).toEqual([
      { date: "2026-08-01", value: 20000 },
      { date: new Date().toISOString().slice(0, 10), value: 12345.67 },
    ]);
  });

  it("replaces today's snapshot point with the live value rather than duplicating it", async () => {
    mockGrandTotal = 500;
    const today = new Date().toISOString().slice(0, 10);
    prismaMock.snapshot.findMany.mockResolvedValue([
      stored(`${today}T00:00:00Z`, { assetsTotal: 450 }),
      stored("2026-01-01T00:00:00Z", { assetsTotal: 400 }),
    ]);

    const result = await snapshotService.getFinancialSummary("hh-1");

    expect(result.sparklines.netWorth).toEqual([
      { date: "2026-01-01", value: 400 },
      { date: today, value: 500 },
    ]);
  });

  it("returns one point per date when the baseline and today's snapshot share a day", async () => {
    // A household's first mutation writes auto:init (the empty plan), and its
    // first Overview load that day writes auto:<today> on the same date.
    prismaMock.snapshot.findMany.mockResolvedValue([
      stored("2026-04-10T09:05:00Z", { income: 2500, assetsTotal: 900 }),
      stored("2026-04-10T09:00:00Z", { income: 0, assetsTotal: 0 }),
    ]);

    const result = await snapshotService.getFinancialSummary("hh-1");

    expect(result.sparklines.netWorth).toEqual([{ date: "2026-04-10", value: 900 }]);
    expect(result.sparklines.income[0]).toEqual({ date: "2026-04-10", value: 2500 });
    expect(result.sparklines.income.filter((p) => p.date === "2026-04-10")).toHaveLength(1);
  });

  it("rounds halfway sparkline and live headline values symmetrically with toGBP", async () => {
    // 0.125 and 10.125 are exact in binary, so these are true halfway cases.
    mockGrandTotal = 1000.125;
    prismaMock.snapshot.findMany.mockResolvedValue([
      stored("2026-04-10T00:00:00Z", { income: 10.125, committed: 10.125, surplus: -0.125 }),
    ]);

    const result = await snapshotService.getFinancialSummary("hh-1");

    expect(result.sparklines.income[0]!.value).toBe(10.13);
    expect(result.sparklines.committed[0]!.value).toBe(10.13);
    expect(result.sparklines.surplus[0]!.value).toBe(-0.13);
    expect(result.current.netWorth).toBe(1000.13);
  });
});

describe("snapshotService.getFinancialSummary — daily history", () => {
  const now = new Date("2026-06-30T23:30:00Z");

  it.each([
    ["on the first load of the day", [stored("2026-06-29T12:00:00Z", { income: 3900 })]],
    ["on a household's first load ever", []],
  ])("stores the live figures as today's auto-snapshot %s", async (_name, rows) => {
    mockSummary = SUMMARY;
    mockGrandTotal = 50000;
    prismaMock.snapshot.findMany.mockResolvedValue(rows);

    await snapshotService.getFinancialSummary("hh-1", now);

    expect(prismaMock.snapshot.createMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.snapshot.createMany).toHaveBeenCalledWith(
      snapshotWrite("auto:2026-06-30", { createdAt: now })
    );
  });

  it("writes nothing once today has an auto-snapshot", async () => {
    prismaMock.snapshot.findMany.mockResolvedValue([
      stored("2026-06-30T08:00:00Z", { income: 3900 }),
    ]);

    await snapshotService.getFinancialSummary("hh-1", now);

    expect(prismaMock.snapshot.createMany).not.toHaveBeenCalled();
    expect(prismaMock.snapshot.upsert).not.toHaveBeenCalled();
    expect(prismaMock.snapshot.update).not.toHaveBeenCalled();
  });

  it("names the day by the UTC date, whatever the server time zone", async () => {
    // 23:30 UTC on 30 June is already 1 July in Auckland (UTC+12).
    const originalTz = process.env.TZ;
    process.env.TZ = "Pacific/Auckland";
    try {
      prismaMock.snapshot.findMany.mockResolvedValue([]);
      await snapshotService.getFinancialSummary("hh-1", now);
      const arg = prismaMock.snapshot.createMany.mock.calls[0]![0]!;
      expect((arg.data as Array<{ name: string }>)[0]!.name).toBe("auto:2026-06-30");
    } finally {
      process.env.TZ = originalTz;
    }
  });

  it("lets a database error reach the caller instead of swallowing it", async () => {
    prismaMock.snapshot.findMany.mockResolvedValue([]);
    prismaMock.snapshot.createMany.mockRejectedValue(new Error("db down"));

    await expect(snapshotService.getFinancialSummary("hh-1", now)).rejects.toThrow("db down");
  });
});

describe("snapshotService.ensureJan1Snapshot", () => {
  const JAN1_NAME = "January 2026 — Auto";

  // Gated on the UTC date: in a negative-offset zone 00:30 UTC on 1 January is
  // still 31 December locally, and 23:30 UTC on 31 December is already 1 January
  // in a positive-offset one.
  it.each([
    ["10:00 UTC on 1 January", "2026-01-01T10:00:00Z", true],
    ["00:30 UTC on 1 January", "2026-01-01T00:30:00Z", true],
    ["15 February", "2026-02-15T10:00:00Z", false],
    ["23:30 UTC on 31 December", "2025-12-31T23:30:00Z", false],
  ])("at %s writes the year's auto snapshot: %p", async (_name, at, writes) => {
    mockSummary = SUMMARY;
    mockGrandTotal = 50000;
    prismaMock.snapshot.findUnique.mockResolvedValue(null);

    await snapshotService.ensureJan1Snapshot("hh-1", new Date(at));

    if (writes) {
      expect(prismaMock.snapshot.findUnique).toHaveBeenCalledWith({
        where: { householdId_name: { householdId: "hh-1", name: JAN1_NAME } },
      });
      expect(prismaMock.snapshot.createMany).toHaveBeenCalledWith(snapshotWrite(JAN1_NAME));
    } else {
      expect(prismaMock.snapshot.findUnique).not.toHaveBeenCalled();
      expect(prismaMock.snapshot.createMany).not.toHaveBeenCalled();
    }
    expect(prismaMock.snapshot.create).not.toHaveBeenCalled();
  });

  it("does nothing when the year's auto snapshot already exists", async () => {
    prismaMock.snapshot.findUnique.mockResolvedValue({ id: "snap-existing" } as any);

    await snapshotService.ensureJan1Snapshot("hh-1", new Date("2026-01-01T10:00:00Z"));

    expect(prismaMock.snapshot.createMany).not.toHaveBeenCalled();
  });

  it("lets a database error reach the caller instead of swallowing it", async () => {
    prismaMock.snapshot.findUnique.mockRejectedValue(new Error("db down"));

    await expect(
      snapshotService.ensureJan1Snapshot("hh-1", new Date("2026-01-01T10:00:00Z"))
    ).rejects.toThrow("db down");
  });
});
