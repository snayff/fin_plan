import { describe, it, expect, beforeEach, mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database", () => ({ prisma: prismaMock }));
import { queryAuditLog } from "./audit-log.service";

const entry = (i: number, changes: unknown = [{ field: "amount", after: 100 }]) => ({
  id: `al_${i}`,
  actorName: "Jane Smith",
  action: "CREATE_INCOME_SOURCE",
  resource: "income-source",
  resourceId: "inc_1",
  changes,
  createdAt: new Date(Date.UTC(2026, 2, 10) - i * 60_000),
});
const findManyArgs = () => prismaMock.auditLog.findMany.mock.calls[0]?.[0];

beforeEach(() => {
  resetPrismaMocks();
  prismaMock.auditLog.findMany.mockResolvedValue([entry(0)] as never);
});

describe("queryAuditLog", () => {
  it("returns entries and a null nextCursor when under the limit", async () => {
    const result = await queryAuditLog({ householdId: "hh_1", limit: 50 });
    expect(result.entries).toHaveLength(1);
    expect(result.nextCursor).toBeNull();
    expect(findManyArgs()?.where).toEqual({ householdId: "hh_1" });
  });

  it("pages with a cursor: limit+1 rows yield a cursor that seeks past the last entry", async () => {
    prismaMock.auditLog.findMany.mockResolvedValue(
      Array.from({ length: 51 }, (_, i) => entry(i)) as never
    );
    const page = await queryAuditLog({ householdId: "hh_1", limit: 50 });
    expect(page.entries).toHaveLength(50);
    expect(page.nextCursor).not.toBeNull();

    prismaMock.auditLog.findMany.mockClear();
    await queryAuditLog({ householdId: "hh_1", limit: 50, cursor: page.nextCursor! });
    const last = entry(49);
    expect(findManyArgs()?.where).toMatchObject({
      householdId: "hh_1",
      OR: [
        { createdAt: { lt: last.createdAt } },
        { createdAt: last.createdAt, id: { lt: "al_49" } },
      ],
    });
  });

  it.each(["not-base64-json", Buffer.from(JSON.stringify({ id: 1 })).toString("base64")])(
    "rejects an invalid cursor (%s)",
    async (cursor) => {
      await expect(queryAuditLog({ householdId: "hh_1", limit: 50, cursor })).rejects.toThrow(
        "Invalid cursor"
      );
    }
  );

  it("filters by actor, resource and date range, always scoped to the household", async () => {
    await queryAuditLog({
      householdId: "hh_1",
      actorId: "user_1",
      resource: "income-source",
      dateFrom: "2026-01-01T00:00:00Z",
      dateTo: "2026-02-01T00:00:00Z",
      limit: 50,
    });
    expect(findManyArgs()?.where).toEqual({
      householdId: "hh_1",
      actorId: "user_1",
      resource: "income-source",
      createdAt: { gte: new Date("2026-01-01T00:00:00Z"), lte: new Date("2026-02-01T00:00:00Z") },
    });
  });

  it("resolves FK ids to household-scoped names, (deleted) when missing, and hides system fields", async () => {
    prismaMock.auditLog.findMany.mockResolvedValue([
      entry(0, [
        { field: "name", after: "Tandem" },
        { field: "linkedAccountId", before: "acc_old", after: "acc_123" },
        { field: "updatedAt", after: "x" },
      ]),
    ] as never);
    prismaMock.account.findMany.mockResolvedValue([{ id: "acc_123", name: "Tandem Savings" }]);

    const result = await queryAuditLog({ householdId: "hh_1", limit: 50 });

    expect(prismaMock.account.findMany).toHaveBeenCalledWith({
      where: { id: { in: ["acc_old", "acc_123"] }, householdId: "hh_1" },
      select: { id: true, name: true },
    });
    expect(result.entries[0]!.changes).toEqual([
      { field: "name", after: "Tandem" },
      { field: "linkedAccountId", before: "(deleted)", after: "Tandem Savings" },
    ]);
  });
});
