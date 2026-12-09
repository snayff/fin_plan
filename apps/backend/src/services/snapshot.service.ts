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
// At most one auto-snapshot is written per day, so ~2 years of history.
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

type WaterfallSummary = Awaited<ReturnType<typeof waterfallService.getWaterfallSummary>>;

/** The five totals a snapshot stores in its own columns, for the sparklines. */
export interface SnapshotTotals {
  income: number;
  committed: number;
  discretionary: number;
  surplus: number;
  assetsTotal: number;
}

/**
 * A snapshot row's content: the full payload (kept for the snapshot view) and
 * the totals the sparklines read, taken from the same figures so the two
 * cannot disagree.
 */
function snapshotContent(summary: WaterfallSummary, assetsTotal: number) {
  const totals: SnapshotTotals = {
    income: summary.income.total,
    committed: committedMonthly(summary.committed),
    discretionary: summary.discretionary.total,
    surplus: summary.surplus.amount,
    assetsTotal,
  };
  return { data: { ...summary, assetsTotal } as object, ...totals };
}

async function buildSnapshotContent(householdId: string) {
  const [waterfall, assets] = await Promise.all([
    waterfallService.getWaterfallSummary(householdId),
    assetsService.getSummary(householdId),
  ]);
  return snapshotContent(waterfall, assets.grandTotal);
}

/** A stored point's totals; null where an old payload lacked the figure. */
type StoredTotals = { [K in keyof SnapshotTotals]: number | null } & { createdAt: Date };

// Snapshots must be in chronological order.
function buildTierSeries(snapshots: StoredTotals[]) {
  const income: Point[] = [];
  const committed: Point[] = [];
  const discretionary: Point[] = [];
  const surplus: Point[] = [];
  const netWorth: Point[] = [];

  for (const snap of snapshots) {
    const date = utcDateKey(snap.createdAt);
    if (snap.income !== null) pushPoint(income, date, snap.income);
    if (snap.committed !== null) pushPoint(committed, date, snap.committed);
    if (snap.discretionary !== null) pushPoint(discretionary, date, snap.discretionary);
    if (snap.surplus !== null) pushPoint(surplus, date, snap.surplus);
    if (snap.assetsTotal !== null) pushPoint(netWorth, date, snap.assetsTotal);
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
    const content = await buildSnapshotContent(householdId);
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
            data: { householdId, name: input.name, isAuto: false, ...content },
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
      const content = await buildSnapshotContent(householdId);
      // Two first loads of the year can race here; skipDuplicates makes the
      // loser's insert a no-op instead of a unique-name failure.
      await prisma.snapshot.createMany({
        data: [{ householdId, name: autoName, isAuto: true, ...content }],
        skipDuplicates: true,
      });
    }
  },

  async ensureBaselineSnapshot(householdId: string) {
    const count = await prisma.snapshot.count({ where: { householdId, isAuto: true } });
    if (count > 0) return;
    const content = await buildSnapshotContent(householdId);
    await prisma.snapshot.createMany({
      data: [{ householdId, name: "auto:init", isAuto: true, ...content }],
      skipDuplicates: true,
    });
  },

  /**
   * The Overview's headline figures and sparklines. Each sparkline is the
   * stored daily history plus a point for today from the live figures, so
   * every change shows at once, whichever part of the plan it touched.
   *
   * History is written here, at most once per household per day: the first
   * load of a day stores the live figures as that day's auto-snapshot. Nothing
   * else writes a daily snapshot, so mutations never rebuild one.
   */
  async getFinancialSummary(
    householdId: string,
    now: Date = new Date()
  ): Promise<FinancialSummary> {
    const [summary, assets, autoSnapshotsDesc] = await Promise.all([
      waterfallService.getWaterfallSummary(householdId),
      assetsService.getSummary(householdId),
      // A bounded window of the newest auto-snapshots, reading only the
      // totals columns (never the payload). Newest first so the cap keeps the
      // latest points; reversed below for chronological order.
      prisma.snapshot.findMany({
        where: { householdId, isAuto: true },
        orderBy: { createdAt: "desc" },
        take: SPARKLINE_SNAPSHOT_LIMIT,
        select: {
          createdAt: true,
          income: true,
          committed: true,
          discretionary: true,
          surplus: true,
          assetsTotal: true,
        },
      }),
    ]);

    const today = utcDateKey(now);
    const newest = autoSnapshotsDesc[0];
    if (!newest || utcDateKey(newest.createdAt) !== today) {
      // skipDuplicates: two first loads of the day can race on the name.
      await prisma.snapshot.createMany({
        data: [
          {
            householdId,
            name: `auto:${today}`,
            isAuto: true,
            createdAt: now,
            ...snapshotContent(summary, assets.grandTotal),
          },
        ],
        skipDuplicates: true,
      });
    }

    const netWorth: number | null = assets.grandTotal > 0 ? toGBP(assets.grandTotal) : null;
    const tierSeries = buildTierSeries([...autoSnapshotsDesc].reverse());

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
