import { prisma } from "../config/database.js";
import {
  NotFoundError,
  ConflictError,
  AuthorizationError,
  isUniqueConstraintError,
} from "../utils/errors.js";
import { waterfallService } from "./waterfall.service.js";
import { assetsService } from "./assets.service.js";
import { audited } from "./audit.service.js";
import type { ActorCtx } from "./audit.service.js";
import { toGBP, AuditAction } from "@finplan/shared";
import { financialSummaryResponseSchema } from "@finplan/shared";
import type { CreateSnapshotInput, RenameSnapshotInput, FinancialSummary } from "@finplan/shared";

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Upper bound on auto-snapshots pulled for the financial-summary sparklines.
// Auto-snapshots accrue ~1/day, so ~2 years of history is a generous window
// while keeping the (potentially large) JSON `data` blob read bounded.
const SPARKLINE_SNAPSHOT_LIMIT = 730;

/**
 * The UTC calendar date of `d` as YYYY-MM-DD. The single date base for every
 * snapshot key and sparkline point: auto-snapshot names, the 1 January check,
 * the date of each stored point and "today" all use it, so they agree around
 * midnight whatever the server's local time zone.
 */
export function utcDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Committed spend per month: bills plus the monthly share of yearly items. */
function committedMonthly(committed: { monthlyTotal?: number; monthlyAvg12?: number }): number {
  return (committed.monthlyTotal ?? 0) + (committed.monthlyAvg12 ?? 0);
}

type Point = { date: string; value: number };

/** The slice of a logger the background refresh needs (Fastify's request.log fits). */
export interface SnapshotErrorLogger {
  error: (obj: object, msg: string) => void;
}

/**
 * Append a point, rounded with toGBP (the one rounding rule for every value
 * the financial summary returns). A second point for the same date replaces
 * the first, so a series never holds two points for one day: on a household's
 * first day the baseline snapshot and today's snapshot share a date.
 */
function pushPoint(series: Point[], date: string, value: number): void {
  const point = { date, value: toGBP(value) };
  if (series[series.length - 1]?.date === date) series[series.length - 1] = point;
  else series.push(point);
}

async function buildSnapshotData(householdId: string): Promise<object> {
  const [waterfall, assets] = await Promise.all([
    waterfallService.getWaterfallSummary(householdId),
    assetsService.getSummary(householdId),
  ]);
  return { ...waterfall, assetsTotal: assets.grandTotal };
}

// Snapshots must be in chronological order.
function buildTierSeries(snapshots: Array<{ data: unknown; createdAt: Date }>) {
  // The persisted snapshot payload is stored as JSON; model the fields this
  // series reads as an optional nested shape rather than `any`.
  type SnapshotData = {
    income?: { total?: number };
    committed?: { monthlyTotal?: number; monthlyAvg12?: number };
    discretionary?: { total?: number };
    surplus?: { amount?: number };
    assetsTotal?: number;
  };
  const income: Point[] = [];
  const committed: Point[] = [];
  const discretionary: Point[] = [];
  const surplus: Point[] = [];
  const netWorth: Point[] = [];

  for (const snap of snapshots) {
    const d = (snap.data ?? {}) as SnapshotData;
    const date = utcDateKey(snap.createdAt);
    if (d.income?.total !== undefined) pushPoint(income, date, d.income.total);
    if (d.committed !== undefined) pushPoint(committed, date, committedMonthly(d.committed));
    if (d.discretionary?.total !== undefined) pushPoint(discretionary, date, d.discretionary.total);
    if (d.surplus?.amount !== undefined) pushPoint(surplus, date, d.surplus.amount);
    if (typeof d.assetsTotal === "number") pushPoint(netWorth, date, d.assetsTotal);
  }

  return { income, committed, discretionary, surplus, netWorth };
}

// Anchor a sparkline series to the live headline value: replace today's point
// (or append one) so the newest point always matches the figure shown above
// it, even when no snapshot was taken after the most recent change.
function withLivePoint(series: Point[], value: number | null, today: string): Point[] {
  if (value === null) return series;
  const out = [...series];
  pushPoint(out, today, value);
  return out;
}

// ─── Service ──────────────────────────────────────────────────────────────────

export const snapshotService = {
  async listSnapshots(householdId: string) {
    return prisma.snapshot.findMany({
      where: { householdId },
      select: { id: true, name: true, isAuto: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    });
  },

  async getSnapshot(householdId: string, id: string) {
    const snapshot = await prisma.snapshot.findUnique({ where: { id } });
    if (!snapshot || snapshot.householdId !== householdId) {
      throw new NotFoundError("Snapshot not found");
    }
    return snapshot;
  },

  async createSnapshot(householdId: string, input: CreateSnapshotInput, ctx: ActorCtx) {
    const data = await buildSnapshotData(householdId);
    try {
      return await audited({
        db: prisma,
        ctx,
        action: AuditAction.CREATE_SNAPSHOT,
        resource: "snapshot",
        resourceId: (after: { id: string }) => after.id,
        beforeFetch: async () => null,
        mutation: (tx) =>
          tx.snapshot.create({
            data: { householdId, name: input.name, isAuto: false, data: data as object },
          }),
      });
    } catch (err: unknown) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictError("A snapshot with that name already exists");
      }
      throw err;
    }
  },

  async renameSnapshot(householdId: string, id: string, input: RenameSnapshotInput, ctx: ActorCtx) {
    const snapshot = await prisma.snapshot.findUnique({ where: { id } });
    if (!snapshot || snapshot.householdId !== householdId) {
      throw new NotFoundError("Snapshot not found");
    }
    if (snapshot.isAuto) {
      throw new AuthorizationError("Auto-snapshots cannot be renamed");
    }
    try {
      return await audited({
        db: prisma,
        ctx,
        action: AuditAction.UPDATE_SNAPSHOT,
        resource: "snapshot",
        resourceId: id,
        beforeFetch: async (tx) =>
          tx.snapshot.findUnique({ where: { id } }) as Promise<Record<string, unknown> | null>,
        mutation: (tx) => tx.snapshot.update({ where: { id }, data: { name: input.name } }),
      });
    } catch (err: unknown) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictError("A snapshot with that name already exists");
      }
      throw err;
    }
  },

  async deleteSnapshot(householdId: string, id: string, ctx: ActorCtx) {
    const snapshot = await prisma.snapshot.findUnique({ where: { id } });
    if (!snapshot || snapshot.householdId !== householdId) {
      throw new NotFoundError("Snapshot not found");
    }
    if (snapshot.isAuto) {
      throw new AuthorizationError("Auto-snapshots cannot be deleted");
    }
    await audited({
      db: prisma,
      ctx,
      action: AuditAction.DELETE_SNAPSHOT,
      resource: "snapshot",
      resourceId: id,
      beforeFetch: async (tx) =>
        tx.snapshot.findUnique({ where: { id } }) as Promise<Record<string, unknown> | null>,
      mutation: (tx) => tx.snapshot.delete({ where: { id } }),
      deletes: true,
    });
  },

  async ensureJan1Snapshot(householdId: string, now: Date = new Date()) {
    const dateKey = utcDateKey(now);
    if (!dateKey.endsWith("-01-01")) return;

    const autoName = `January ${dateKey.slice(0, 4)} — Auto`;
    const exists = await prisma.snapshot.findUnique({
      where: { householdId_name: { householdId, name: autoName } },
    });
    if (!exists) {
      const data = await buildSnapshotData(householdId);
      // upsert, not create: two first loads of the year can race here, and the
      // loser must not fail its request on the unique name.
      await prisma.snapshot.upsert({
        where: { householdId_name: { householdId, name: autoName } },
        create: { householdId, name: autoName, isAuto: true, data: data as object },
        update: {},
      });
    }
  },

  async ensureBaselineSnapshot(householdId: string) {
    const count = await prisma.snapshot.count({ where: { householdId, isAuto: true } });
    if (count > 0) return;
    const data = await buildSnapshotData(householdId);
    await prisma.snapshot.upsert({
      where: { householdId_name: { householdId, name: "auto:init" } },
      create: { householdId, name: "auto:init", isAuto: true, data: data as object },
      update: {},
    });
  },

  async ensureTodayAutoSnapshot(householdId: string, now: Date = new Date()) {
    const name = `auto:${utcDateKey(now)}`;
    const data = await buildSnapshotData(householdId);
    await prisma.snapshot.upsert({
      where: { householdId_name: { householdId, name } },
      create: { householdId, name, isAuto: true, data: data as object },
      update: { data: data as object },
    });
  },

  /**
   * Refresh today's auto-snapshot without holding up the caller, for use
   * after a response has been sent. A failure cannot reach the client by
   * then, so it is logged rather than dropped.
   */
  refreshTodayAutoSnapshotInBackground(householdId: string, log: SnapshotErrorLogger): void {
    this.ensureTodayAutoSnapshot(householdId).catch((err: unknown) => {
      log.error({ err, householdId }, "Failed to refresh today's auto-snapshot");
    });
  },

  async getFinancialSummary(householdId: string): Promise<FinancialSummary> {
    const [summary, assets, autoSnapshotsDesc] = await Promise.all([
      waterfallService.getWaterfallSummary(householdId),
      assetsService.getSummary(householdId),
      // Sparklines only need a bounded, recent window of auto-snapshots. Auto-
      // snapshots accrue roughly one per day, so cap at ~2 years to keep the
      // blob read bounded regardless of household age. Fetch most-recent-first
      // so the cap keeps the newest points, then reverse for chronological order.
      prisma.snapshot.findMany({
        where: { householdId, isAuto: true },
        orderBy: { createdAt: "desc" },
        take: SPARKLINE_SNAPSHOT_LIMIT,
        select: { data: true, createdAt: true },
      }),
    ]);

    const netWorth: number | null = assets.grandTotal > 0 ? toGBP(assets.grandTotal) : null;
    const autoSnapshots = [...autoSnapshotsDesc].reverse();
    const tierSeries = buildTierSeries(autoSnapshots);
    const today = utcDateKey(new Date());

    const current = {
      netWorth,
      income: toGBP(summary.income.total),
      committed: toGBP(committedMonthly(summary.committed)),
      discretionary: toGBP(summary.discretionary.total),
      surplus: toGBP(summary.surplus.amount),
    };

    return financialSummaryResponseSchema.parse({
      current,
      sparklines: {
        netWorth: withLivePoint(tierSeries.netWorth, current.netWorth, today),
        income: withLivePoint(tierSeries.income, current.income, today),
        committed: withLivePoint(tierSeries.committed, current.committed, today),
        discretionary: withLivePoint(tierSeries.discretionary, current.discretionary, today),
        surplus: withLivePoint(tierSeries.surplus, current.surplus, today),
      },
    });
  },
};
