import { describe, it, expect, beforeEach, mock, spyOn } from "bun:test";
import type { PrismaClient } from "@prisma/client";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database", () => ({ prisma: prismaMock }));

import {
  purgeExpiredRefreshTokens,
  purgeOldAuditLogs,
  RETENTION_DAYS,
  runRetentionPass,
  startRetentionJob,
} from "./retention.service";

const db = prismaMock as unknown as PrismaClient;
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  resetPrismaMocks();
  prismaMock.auditLog.deleteMany.mockResolvedValue({ count: 5 });
  prismaMock.refreshToken.deleteMany.mockResolvedValue({ count: 3 });
});

describe("retention purges", () => {
  it("purgeOldAuditLogs deletes rows older than 180 days, without auditing itself", async () => {
    expect(RETENTION_DAYS).toBe(180);
    expect(await purgeOldAuditLogs(db)).toBe(5);
    const cutoff = prismaMock.auditLog.deleteMany.mock.calls[0]?.[0]?.where?.createdAt as {
      lt: Date;
    };
    expect(Math.abs(cutoff.lt.getTime() - (Date.now() - 180 * DAY))).toBeLessThan(5_000);
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
  });

  it("purgeExpiredRefreshTokens deletes idle- or absolutely-expired tokens", async () => {
    expect(await purgeExpiredRefreshTokens(db)).toBe(3);
    expect(prismaMock.refreshToken.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { expiresAt: { lt: expect.any(Date) } },
          { sessionExpiresAt: { lt: expect.any(Date) } },
        ],
      },
    });
  });
});

describe("runRetentionPass", () => {
  it("runs both purges", async () => {
    await runRetentionPass(db);
    expect(prismaMock.auditLog.deleteMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.refreshToken.deleteMany).toHaveBeenCalledTimes(1);
  });

  it("still purges refresh tokens when the audit-log purge fails, and does not throw", async () => {
    prismaMock.auditLog.deleteMany.mockRejectedValue(new Error("db down"));
    const errSpy = spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(runRetentionPass(db)).resolves.toBeUndefined();
      expect(errSpy).toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
    expect(prismaMock.refreshToken.deleteMany).toHaveBeenCalledTimes(1);
  });
});

describe("startRetentionJob", () => {
  it("schedules the boot pass and the daily interval once, however often it is called", () => {
    const timeout = spyOn(globalThis, "setTimeout");
    const interval = spyOn(globalThis, "setInterval");
    try {
      startRetentionJob(db);
      startRetentionJob(db);
      expect(timeout).toHaveBeenCalledTimes(1);
      expect(interval).toHaveBeenCalledTimes(1);
    } finally {
      // The timers are unref'd, so they never hold the process open.
      timeout.mockRestore();
      interval.mockRestore();
    }
  });
});
