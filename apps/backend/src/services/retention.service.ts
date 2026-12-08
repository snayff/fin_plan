import type { PrismaClient } from "@prisma/client";

export const RETENTION_DAYS = 180;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
const BOOT_DELAY_MS = 60 * 1000;

export async function purgeOldAuditLogs(db: PrismaClient): Promise<number> {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * ONE_DAY_MS);
  const { count } = await db.auditLog.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });
  return count;
}

/**
 * Delete refresh tokens that can no longer be used: past their idle expiry or
 * past the absolute session expiry. Every refresh rotates the token and adds a
 * row, so without this the table grows without bound. Revoked tokens that have
 * not expired yet stay until they do, so reuse detection still sees them.
 *
 * One batch delete; both expiry columns are indexed, so the OR is served by
 * the two indexes rather than a scan of every token.
 */
export async function purgeExpiredRefreshTokens(db: PrismaClient): Promise<number> {
  const now = new Date();
  const { count } = await db.refreshToken.deleteMany({
    where: { OR: [{ expiresAt: { lt: now } }, { sessionExpiresAt: { lt: now } }] },
  });
  return count;
}

/**
 * One retention pass: every purge runs, and one failing does not stop the
 * others. Failures are logged, never thrown, because this runs on a timer.
 */
export async function runRetentionPass(db: PrismaClient): Promise<void> {
  const jobs: Array<[string, (db: PrismaClient) => Promise<number>]> = [
    ["purgeOldAuditLogs", purgeOldAuditLogs],
    ["purgeExpiredRefreshTokens", purgeExpiredRefreshTokens],
  ];
  for (const [name, job] of jobs) {
    try {
      await job(db);
    } catch (err) {
      console.error(`${name} failed:`, err);
    }
  }
}

let started = false;
export function startRetentionJob(db: PrismaClient): void {
  if (started) return;
  started = true;
  setTimeout(() => void runRetentionPass(db), BOOT_DELAY_MS).unref();
  setInterval(() => void runRetentionPass(db), CLEANUP_INTERVAL_MS).unref();
}
