import { describe, it, expect, beforeEach } from "bun:test";
import { mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database", () => ({ prisma: prismaMock }));

import {
  purgeExpiredRefreshTokens,
  purgeOldAuditLogs,
  RETENTION_DAYS,
  runRetentionPass,
} from "./retention.service";

beforeEach(() => resetPrismaMocks());

describe("purgeOldAuditLogs", () => {
  it("deletes rows older than RETENTION_DAYS and returns the count", async () => {
    prismaMock.auditLog.deleteMany.mockResolvedValue({ count: 5 } as any);
    const deleted = await purgeOldAuditLogs(prismaMock as any);
    expect(deleted).toBe(5);
    expect(prismaMock.auditLog.deleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          createdAt: expect.objectContaining({ lt: expect.any(Date) }),
        }),
      })
    );
  });

  it("does not write an audit row for its own activity", async () => {
    prismaMock.auditLog.deleteMany.mockResolvedValue({ count: 0 } as any);
    await purgeOldAuditLogs(prismaMock as any);
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
  });

  it("RETENTION_DAYS is 180", () => {
    expect(RETENTION_DAYS).toBe(180);
  });
});

describe("purgeExpiredRefreshTokens", () => {
  it("deletes idle- or absolutely-expired refresh tokens and returns the count", async () => {
    prismaMock.refreshToken.deleteMany.mockResolvedValue({ count: 3 } as any);
    const removed = await purgeExpiredRefreshTokens(prismaMock as any);
    expect(removed).toBe(3);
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
  it("runs both the audit-log and the refresh-token purge", async () => {
    prismaMock.auditLog.deleteMany.mockResolvedValue({ count: 0 } as any);
    prismaMock.refreshToken.deleteMany.mockResolvedValue({ count: 0 } as any);
    await runRetentionPass(prismaMock as any);
    expect(prismaMock.auditLog.deleteMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.refreshToken.deleteMany).toHaveBeenCalledTimes(1);
  });

  it("still purges refresh tokens when the audit-log purge fails, and does not throw", async () => {
    prismaMock.auditLog.deleteMany.mockRejectedValue(new Error("db down"));
    prismaMock.refreshToken.deleteMany.mockResolvedValue({ count: 1 } as any);
    const origError = console.error;
    console.error = () => {};
    try {
      await expect(runRetentionPass(prismaMock as any)).resolves.toBeUndefined();
    } finally {
      console.error = origError;
    }
    expect(prismaMock.refreshToken.deleteMany).toHaveBeenCalledTimes(1);
  });
});
