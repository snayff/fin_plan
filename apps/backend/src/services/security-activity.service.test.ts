import { describe, it, expect, beforeEach, mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database", () => ({ prisma: prismaMock }));

import { querySecurityActivity } from "./security-activity.service";

const row = (i: number, metadata: { ip: string } | null = null) => ({
  id: `log-${i}`,
  action: "LOGIN_SUCCESS",
  createdAt: new Date(Date.UTC(2024, 0, 15 - i, 10)),
  metadata,
});
const findManyArgs = (call = 0) => prismaMock.auditLog.findMany.mock.calls[call]?.[0];

beforeEach(() => resetPrismaMocks());

describe("querySecurityActivity", () => {
  it("queries only the user's own non-refresh events, selecting no ip or user agent", async () => {
    prismaMock.auditLog.findMany.mockResolvedValue([row(0, { ip: "1.2.3.4" })]);

    const result = await querySecurityActivity({ userId: "user-1", limit: 50 });

    expect(findManyArgs()).toEqual({
      where: { userId: "user-1", householdId: null, action: { not: "TOKEN_REFRESH" } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 51,
      select: { id: true, action: true, createdAt: true, metadata: true },
    });
    expect(result).toEqual({
      entries: [
        {
          id: "log-0",
          action: "LOGIN_SUCCESS",
          createdAt: "2024-01-15T10:00:00.000Z",
          metadata: { ip: "1.2.3.4" },
        },
      ],
      nextCursor: null,
    });
  });

  it("pages with a cursor: limit+1 rows yield a cursor that seeks past the last entry", async () => {
    prismaMock.auditLog.findMany.mockResolvedValueOnce([row(0), row(1), row(2)]);
    const page = await querySecurityActivity({ userId: "user-1", limit: 2 });
    expect(page.entries.map((e) => e.id)).toEqual(["log-0", "log-1"]);
    expect(page.nextCursor).toEqual(expect.any(String));

    prismaMock.auditLog.findMany.mockResolvedValueOnce([]);
    await querySecurityActivity({ userId: "user-1", limit: 2, cursor: page.nextCursor! });
    expect(findManyArgs(1)?.where).toMatchObject({
      userId: "user-1",
      OR: [
        { createdAt: { lt: row(1).createdAt } },
        { createdAt: row(1).createdAt, id: { lt: "log-1" } },
      ],
    });
  });

  it("throws 400 for an invalid cursor", async () => {
    await expect(
      querySecurityActivity({ userId: "user-1", limit: 50, cursor: "not-valid-base64!!" })
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
