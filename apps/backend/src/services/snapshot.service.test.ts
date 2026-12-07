import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));

// Mock waterfallService so snapshot creation doesn't need DB for summary.
// Shape covers both buildSnapshotData (which only stores the raw object, and
// existing tests assert `incomeTotalMonthly: 0` is present) and
// getFinancialSummary (which reads income/committed/discretionary/surplus).
mock.module("./waterfall.service.js", () => ({
  waterfallService: {
    getWaterfallSummary: async () => ({
      incomeTotalMonthly: 0,
      income: { total: 0 },
      committed: { monthlyTotal: 0, monthlyAvg12: 0 },
      discretionary: { total: 0 },
      surplus: { amount: 0 },
    }),
  },
}));

let mockGrandTotal = 0;
mock.module("./assets.service.js", () => ({
  assetsService: {
    getSummary: async () => ({ assetTotals: {}, accountTotals: {}, grandTotal: mockGrandTotal }),
  },
}));

const { snapshotService } = await import("./snapshot.service.js");

const testCtx = {
  householdId: "hh-1",
  actorId: "user-1",
  actorName: "Alice",
};

beforeEach(() => {
  resetPrismaMocks();
  mockGrandTotal = 0;
  prismaMock.auditLog.create.mockResolvedValue({} as any);
});

describe("snapshotService.listSnapshots", () => {
  it("returns snapshots without full data field", async () => {
    prismaMock.snapshot.findMany.mockResolvedValue([
      { id: "s-1", name: "Test", isAuto: false, createdAt: new Date() },
    ] as any);

    const result = await snapshotService.listSnapshots("hh-1");

    expect(prismaMock.snapshot.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: { id: true, name: true, isAuto: true, createdAt: true },
      })
    );
    expect(result).toHaveLength(1);
  });
});

describe("snapshotService.getSnapshot", () => {
  it("throws NotFoundError when not found", async () => {
    prismaMock.snapshot.findUnique.mockResolvedValue(null);

    await expect(snapshotService.getSnapshot("hh-1", "s-1")).rejects.toThrow("Snapshot not found");
  });

  it("throws NotFoundError when owned by different household", async () => {
    prismaMock.snapshot.findUnique.mockResolvedValue({
      id: "s-1",
      householdId: "hh-other",
    } as any);

    await expect(snapshotService.getSnapshot("hh-1", "s-1")).rejects.toThrow("Snapshot not found");
  });
});

describe("snapshotService.createSnapshot", () => {
  it("populates data from waterfallService and creates snapshot", async () => {
    prismaMock.snapshot.create.mockResolvedValue({ id: "s-1", name: "My Snapshot" } as any);

    await snapshotService.createSnapshot("hh-1", { name: "My Snapshot" }, testCtx);

    expect(prismaMock.snapshot.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        householdId: "hh-1",
        name: "My Snapshot",
        isAuto: false,
        data: expect.objectContaining({ incomeTotalMonthly: 0 }),
      }),
    });
  });

  it("throws ConflictError on duplicate name (P2002)", async () => {
    prismaMock.snapshot.create.mockRejectedValue({ code: "P2002" });

    await expect(
      snapshotService.createSnapshot("hh-1", { name: "Duplicate" }, testCtx)
    ).rejects.toThrow("A snapshot with that name already exists");
  });
});

describe("snapshotService.renameSnapshot", () => {
  it("throws ConflictError on duplicate name (P2002)", async () => {
    prismaMock.snapshot.findUnique.mockResolvedValue({
      id: "s-1",
      householdId: "hh-1",
    } as any);
    prismaMock.snapshot.update.mockRejectedValue({ code: "P2002" });

    await expect(
      snapshotService.renameSnapshot("hh-1", "s-1", { name: "Duplicate" }, testCtx)
    ).rejects.toThrow("A snapshot with that name already exists");
  });
});

describe("snapshotService.deleteSnapshot", () => {
  it("deletes when ownership verified", async () => {
    prismaMock.snapshot.findUnique.mockResolvedValue({
      id: "s-1",
      householdId: "hh-1",
    } as any);
    prismaMock.snapshot.delete.mockResolvedValue({} as any);

    await snapshotService.deleteSnapshot("hh-1", "s-1", testCtx);

    expect(prismaMock.snapshot.delete).toHaveBeenCalledWith({ where: { id: "s-1" } });
  });
});

describe("snapshotService.ensureBaselineSnapshot", () => {
  it("creates auto:init snapshot when no auto-snapshots exist", async () => {
    prismaMock.snapshot.count.mockResolvedValue(0);
    prismaMock.snapshot.upsert.mockResolvedValue({ id: "snap-init", name: "auto:init" } as any);

    await snapshotService.ensureBaselineSnapshot("hh-1");

    expect(prismaMock.snapshot.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { householdId_name: { householdId: "hh-1", name: "auto:init" } },
        create: expect.objectContaining({ householdId: "hh-1", name: "auto:init", isAuto: true }),
      })
    );
  });

  it("does nothing when auto-snapshots already exist", async () => {
    prismaMock.snapshot.count.mockResolvedValue(2);

    await snapshotService.ensureBaselineSnapshot("hh-1");

    expect(prismaMock.snapshot.upsert).not.toHaveBeenCalled();
  });

  it("is idempotent — second call with existing row is a no-op upsert", async () => {
    prismaMock.snapshot.count.mockResolvedValue(0);
    prismaMock.snapshot.upsert.mockResolvedValue({ id: "snap-init", name: "auto:init" } as any);

    await snapshotService.ensureBaselineSnapshot("hh-1");
    await snapshotService.ensureBaselineSnapshot("hh-1");

    // upsert called twice but update: {} means second call changes nothing
    expect(prismaMock.snapshot.upsert).toHaveBeenCalledTimes(2);
    const call = prismaMock.snapshot.upsert.mock.calls[0]![0];
    expect(call.update).toEqual({});
  });
});

describe("snapshot audit logging", () => {
  const ctx = {
    householdId: "hh-1",
    actorId: "user-1",
    actorName: "Alice",
  };

  beforeEach(() => {
    prismaMock.auditLog.create.mockResolvedValue({} as any);
  });

  it("writes a CREATE_SNAPSHOT audit entry", async () => {
    prismaMock.snapshot.create.mockResolvedValue({
      id: "s-new",
      name: "Q1",
      isAuto: false,
      householdId: "hh-1",
      createdAt: new Date(),
      updatedAt: new Date(),
      data: {},
    } as any);

    await snapshotService.createSnapshot("hh-1", { name: "Q1" }, ctx);

    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "CREATE_SNAPSHOT",
          resource: "snapshot",
          resourceId: "s-new",
          actorId: "user-1",
        }),
      })
    );
  });

  it("writes an UPDATE_SNAPSHOT audit entry on rename", async () => {
    prismaMock.snapshot.findUnique.mockResolvedValueOnce({
      id: "s-1",
      householdId: "hh-1",
      isAuto: false,
      name: "Old",
    } as any);
    prismaMock.snapshot.update.mockResolvedValue({
      id: "s-1",
      householdId: "hh-1",
      name: "New",
      isAuto: false,
    } as any);

    await snapshotService.renameSnapshot("hh-1", "s-1", { name: "New" }, ctx);

    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "UPDATE_SNAPSHOT",
          resource: "snapshot",
          resourceId: "s-1",
        }),
      })
    );
  });

  it("writes a DELETE_SNAPSHOT audit entry", async () => {
    prismaMock.snapshot.findUnique.mockResolvedValueOnce({
      id: "s-1",
      householdId: "hh-1",
      isAuto: false,
      name: "Q1",
    } as any);
    prismaMock.snapshot.delete.mockResolvedValue({} as any);

    await snapshotService.deleteSnapshot("hh-1", "s-1", ctx);

    expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "DELETE_SNAPSHOT",
          resource: "snapshot",
          resourceId: "s-1",
        }),
      })
    );
  });
});

describe("snapshotService.getFinancialSummary", () => {
  it("bounds the auto-snapshot query (take + where isAuto), most recent first", async () => {
    prismaMock.snapshot.findMany.mockResolvedValue([] as any);

    await snapshotService.getFinancialSummary("hh-1");

    expect(prismaMock.snapshot.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ householdId: "hh-1", isAuto: true }),
        orderBy: { createdAt: "desc" },
        take: expect.any(Number),
        select: { data: true, createdAt: true },
      })
    );
    const call = prismaMock.snapshot.findMany.mock.calls.find(
      (c: any[]) => c[0]?.where?.isAuto === true
    );
    expect(call![0].take).toBeGreaterThan(0);
  });

  it("builds sparklines in chronological order even though the query returns desc", async () => {
    // Query returns most-recent-first (desc); output sparklines must be oldest-first.
    prismaMock.snapshot.findMany.mockResolvedValue([
      {
        data: { income: { total: 3000 }, assetsTotal: 300 },
        createdAt: new Date("2026-03-01T00:00:00Z"),
      },
      {
        data: { income: { total: 2000 }, assetsTotal: 200 },
        createdAt: new Date("2026-02-01T00:00:00Z"),
      },
      {
        data: { income: { total: 1000 }, assetsTotal: 100 },
        createdAt: new Date("2026-01-01T00:00:00Z"),
      },
    ] as any);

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
      { date: "2026-03-01", value: 300 },
    ]);
  });

  it("ends each sparkline on the live headline value when snapshots are stale", async () => {
    // Regression: asset edits didn't snapshot, so the net-worth sparkline
    // showed an old value that disagreed with the headline figure.
    mockGrandTotal = 12345.67;
    prismaMock.snapshot.findMany.mockResolvedValue([
      { data: { assetsTotal: 20000 }, createdAt: new Date("2026-08-01T00:00:00Z") },
    ] as any);

    const result = await snapshotService.getFinancialSummary("hh-1");
    const today = new Date().toISOString().slice(0, 10);

    expect(result.current.netWorth).toBe(12345.67);
    expect(result.sparklines.netWorth).toEqual([
      { date: "2026-08-01", value: 20000 },
      { date: today, value: 12345.67 },
    ]);
  });

  it("replaces today's snapshot point with the live value rather than duplicating it", async () => {
    mockGrandTotal = 500;
    const today = new Date().toISOString().slice(0, 10);
    prismaMock.snapshot.findMany.mockResolvedValue([
      { data: { assetsTotal: 450 }, createdAt: new Date(`${today}T00:00:00Z`) },
      { data: { assetsTotal: 400 }, createdAt: new Date("2026-01-01T00:00:00Z") },
    ] as any);

    const result = await snapshotService.getFinancialSummary("hh-1");

    expect(result.sparklines.netWorth).toEqual([
      { date: "2026-01-01", value: 400 },
      { date: today, value: 500 },
    ]);
  });
});

describe("snapshotService.ensureJan1Snapshot", () => {
  it("creates auto snapshot when now is Jan 1", async () => {
    const jan1 = new Date("2026-01-01T10:00:00Z");

    prismaMock.snapshot.findUnique.mockResolvedValue(null);
    prismaMock.snapshot.create.mockResolvedValue({
      id: "snap-1",
      name: "January 2026 — Auto",
    } as any);
    // Mock for createSnapshot's internal getWaterfallSummary call
    prismaMock.incomeSource.findMany.mockResolvedValue([]);
    prismaMock.committedItem.findMany.mockResolvedValue([]);
    prismaMock.discretionaryItem.findMany.mockResolvedValue([]);
    prismaMock.householdSettings.findUnique.mockResolvedValue(null);

    await snapshotService.ensureJan1Snapshot("hh-1", jan1);

    expect(prismaMock.snapshot.findUnique).toHaveBeenCalledWith({
      where: { householdId_name: { householdId: "hh-1", name: "January 2026 — Auto" } },
    });
  });

  it("does nothing when now is not Jan 1", async () => {
    const feb15 = new Date("2026-02-15T10:00:00Z");

    await snapshotService.ensureJan1Snapshot("hh-1", feb15);

    expect(prismaMock.snapshot.findUnique).not.toHaveBeenCalled();
  });

  it("does nothing when auto snapshot already exists", async () => {
    const jan1 = new Date("2026-01-01T10:00:00Z");

    prismaMock.snapshot.findUnique.mockResolvedValue({ id: "snap-existing" } as any);

    await snapshotService.ensureJan1Snapshot("hh-1", jan1);

    expect(prismaMock.snapshot.create).not.toHaveBeenCalled();
    expect(prismaMock.snapshot.upsert).not.toHaveBeenCalled();
  });

  it("writes with an upsert so two first loads of the year cannot collide on the name", async () => {
    prismaMock.snapshot.findUnique.mockResolvedValue(null);
    prismaMock.snapshot.upsert.mockResolvedValue({ id: "snap-1" } as any);

    await snapshotService.ensureJan1Snapshot("hh-1", new Date("2026-01-01T10:00:00Z"));

    expect(prismaMock.snapshot.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { householdId_name: { householdId: "hh-1", name: "January 2026 — Auto" } },
        update: {},
      })
    );
    expect(prismaMock.snapshot.create).not.toHaveBeenCalled();
  });

  it("lets a database error reach the caller instead of swallowing it", async () => {
    prismaMock.snapshot.findUnique.mockRejectedValue(new Error("db down"));

    await expect(
      snapshotService.ensureJan1Snapshot("hh-1", new Date("2026-01-01T10:00:00Z"))
    ).rejects.toThrow("db down");
  });

  it("gates on UTC date, not local time (early-UTC Jan 1 still triggers)", async () => {
    // 00:30 UTC on Jan 1 — in any negative-offset local TZ this is still
    // Dec 31 locally, so a getMonth()/getDate() implementation would skip it.
    // UTC accessors must classify it as Jan 1 and use the UTC year.
    const earlyJan1 = new Date(Date.UTC(2026, 0, 1, 0, 30, 0));

    prismaMock.snapshot.findUnique.mockResolvedValue(null);
    prismaMock.snapshot.create.mockResolvedValue({ id: "snap-1" } as any);
    prismaMock.incomeSource.findMany.mockResolvedValue([]);
    prismaMock.committedItem.findMany.mockResolvedValue([]);
    prismaMock.discretionaryItem.findMany.mockResolvedValue([]);
    prismaMock.householdSettings.findUnique.mockResolvedValue(null);

    await snapshotService.ensureJan1Snapshot("hh-1", earlyJan1);

    expect(prismaMock.snapshot.findUnique).toHaveBeenCalledWith({
      where: { householdId_name: { householdId: "hh-1", name: "January 2026 — Auto" } },
    });
  });

  it("does not trigger for a late-UTC Dec 31 even if local time is Jan 1", async () => {
    // 23:30 UTC on Dec 31 — in any positive-offset local TZ this is already
    // Jan 1 locally, but UTC accessors must keep it gated out.
    const lateDec31 = new Date(Date.UTC(2025, 11, 31, 23, 30, 0));

    await snapshotService.ensureJan1Snapshot("hh-1", lateDec31);

    expect(prismaMock.snapshot.findUnique).not.toHaveBeenCalled();
  });
});

describe("snapshotService.ensureTodayAutoSnapshot", () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = originalTz;
  });

  it("names today's snapshot by the UTC date, whatever the server time zone", async () => {
    // 23:30 UTC on 30 June is already 1 July in Auckland (UTC+12). The name
    // must match the UTC date the sparkline reads from createdAt.
    process.env.TZ = "Pacific/Auckland";
    prismaMock.snapshot.upsert.mockResolvedValue({ id: "snap-1" } as any);

    await snapshotService.ensureTodayAutoSnapshot("hh-1", new Date("2026-06-30T23:30:00Z"));

    expect(prismaMock.snapshot.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { householdId_name: { householdId: "hh-1", name: "auto:2026-06-30" } },
      })
    );
  });

  it("lets a database error reach the caller instead of swallowing it", async () => {
    prismaMock.snapshot.upsert.mockRejectedValue(new Error("db down"));

    await expect(snapshotService.ensureTodayAutoSnapshot("hh-1")).rejects.toThrow("db down");
  });
});

describe("snapshotService.refreshTodayAutoSnapshotInBackground", () => {
  it("logs a failure with the household id instead of dropping it", async () => {
    prismaMock.snapshot.upsert.mockRejectedValue(new Error("db down"));
    const errors: Array<{ obj: object; msg: string }> = [];

    snapshotService.refreshTodayAutoSnapshotInBackground("hh-1", {
      error: (obj, msg) => errors.push({ obj, msg }),
    });
    await new Promise((r) => setTimeout(r, 0));

    expect(errors).toHaveLength(1);
    expect(errors[0]!.msg).toBe("Failed to refresh today's auto-snapshot");
    expect(errors[0]!.obj).toMatchObject({ householdId: "hh-1" });
    expect((errors[0]!.obj as { err: Error }).err.message).toBe("db down");
  });
});

describe("snapshotService.getFinancialSummary — first day and rounding", () => {
  it("returns one point per date when the baseline and today's snapshot share a day", async () => {
    // A household's first mutation writes auto:init (the empty plan) and then
    // auto:<today> on the same date.
    prismaMock.snapshot.findMany.mockResolvedValue([
      {
        data: { income: { total: 2500 }, assetsTotal: 900 },
        createdAt: new Date("2026-04-10T09:05:00Z"),
      },
      {
        data: { income: { total: 0 }, assetsTotal: 0 },
        createdAt: new Date("2026-04-10T09:00:00Z"),
      },
    ] as any);

    const result = await snapshotService.getFinancialSummary("hh-1");

    expect(result.sparklines.netWorth).toEqual([{ date: "2026-04-10", value: 900 }]);
    expect(result.sparklines.income[0]).toEqual({ date: "2026-04-10", value: 2500 });
    expect(result.sparklines.income.filter((p) => p.date === "2026-04-10")).toHaveLength(1);
  });

  it("rounds halfway sparkline values symmetrically with toGBP", async () => {
    // 0.125 and 10.125 are exact in binary, so these are true halfway cases.
    prismaMock.snapshot.findMany.mockResolvedValue([
      {
        data: {
          income: { total: 10.125 },
          committed: { monthlyTotal: 10, monthlyAvg12: 0.125 },
          surplus: { amount: -0.125 },
        },
        createdAt: new Date("2026-04-10T00:00:00Z"),
      },
    ] as any);

    const result = await snapshotService.getFinancialSummary("hh-1");

    expect(result.sparklines.income[0]!.value).toBe(10.13);
    expect(result.sparklines.committed[0]!.value).toBe(10.13);
    expect(result.sparklines.surplus[0]!.value).toBe(-0.13);
  });

  it("rounds the live headline values with the same rule", async () => {
    mockGrandTotal = 1000.125;
    prismaMock.snapshot.findMany.mockResolvedValue([]);

    const result = await snapshotService.getFinancialSummary("hh-1");

    expect(result.current.netWorth).toBe(1000.13);
  });
});
