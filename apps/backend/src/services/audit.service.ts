import { prisma } from "../config/database";
import type { Prisma, PrismaClient } from "@prisma/client";

// Universal: every model carries these, never user-meaningful
const SYSTEM_FIELDS = new Set([
  "id",
  "householdId",
  "createdAt",
  "updatedAt",
  "sortOrder",
  "lastReviewedAt",
  "subcategoryId",
  "yearAdded",
  "tokenHash",
  "passwordHash",
  "twoFactorSecret",
  "twoFactorBackupCodes",
  "twoFactorEnabled", // future-proofs for 2FA endpoints
  "refreshToken",
  "token",
  "password",
  "email",
]);

// Per-resource: fields that exist on the row but the user does not directly drive
const RESOURCE_FIELD_DENYLIST: Record<string, Set<string>> = {
  "committed-item": new Set(["isPlannerOwned"]),
  "discretionary-item": new Set(["isPlannerOwned"]),
  "planner-goal": new Set(["scheduledThisYear"]),
};

export function isHiddenField(field: string, resource?: string): boolean {
  if (SYSTEM_FIELDS.has(field)) return true;
  if (resource && RESOURCE_FIELD_DENYLIST[resource]?.has(field)) return true;
  return false;
}

export function filterChanges<T extends { field: string }>(changes: T[], resource?: string): T[] {
  return changes.filter((c) => !isHiddenField(c.field, resource));
}

export interface AuditLogEntry {
  userId?: string;
  action: string;
  resource?: string;
  resourceId?: string;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string;
  userAgent?: string;
  actorName?: string;
  actorId?: string;
  householdId?: string;
}

/**
 * Transient Prisma error codes that justify a single retry.
 * P1001 = can't reach DB; P1002 = DB connection timeout; P1008 = operation timeout;
 * P1017 = server closed connection; P2024 = connection pool timeout.
 * Non-transient codes (schema errors, constraint violations, etc.) fail immediately.
 */
const TRANSIENT_AUDIT_ERROR_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);

function isTransientAuditError(err: unknown): boolean {
  if (err === null || typeof err !== "object") return false;
  const code = (err as { code?: unknown }).code;
  return typeof code === "string" && TRANSIENT_AUDIT_ERROR_CODES.has(code);
}

/** Redact PII-ish fields before logging an audit payload to stderr. */
function redactAuditEntry(entry: AuditLogEntry): Record<string, unknown> {
  const {
    metadata: _metadata,
    userAgent: _ua,
    ipAddress: _ip,
    actorName: _actorName,
    ...safe
  } = entry;
  return {
    ...safe,
    metadata: "[redacted]",
  };
}

/**
 * Durable audit write for mutationless events (login attempts, refresh, logout).
 *
 * Retries once after 100ms on transient Prisma errors (P1001 / P2024).
 * On retry exhaustion, logs a structured error with a redacted payload and rethrows.
 *
 * For mutations, use `audited()` instead.
 */
export async function auditEvent(entry: AuditLogEntry): Promise<void> {
  const MAX_ATTEMPTS = 2;
  const BACKOFF_MS = 100;

  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      await prisma.auditLog.create({ data: entry });
      return;
    } catch (err) {
      lastError = err;
      if (attempt < MAX_ATTEMPTS && isTransientAuditError(err)) {
        await new Promise((r) => setTimeout(r, BACKOFF_MS));
        continue;
      }
      break;
    }
  }

  console.error("Audit log write failed after retries:", {
    entry: redactAuditEntry(entry),
    error: lastError instanceof Error ? lastError.message : String(lastError),
  });
  throw lastError;
}

// ── transactional wrapper ─────────────────────────────────────────────────────

export type ActorCtx = {
  householdId: string;
  actorId: string;
  actorName: string;
  ipAddress?: string;
  userAgent?: string;
};

/** The actor fields of an audit entry, spread from the caller's context. */
export function actorFields(ctx: ActorCtx) {
  return {
    householdId: ctx.householdId,
    actorId: ctx.actorId,
    actorName: ctx.actorName,
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
  };
}

export type AuditChange = {
  field: string;
  before?: unknown;
  after?: unknown;
};

const FLAT_JSON_ALLOWLIST: Record<string, Set<string>> = {
  "household-settings": new Set(["stalenessThresholds"]),
};

function isFlatJsonField(resource: string | undefined, field: string): boolean {
  if (!resource) return false;
  return FLAT_JSON_ALLOWLIST[resource]?.has(field) ?? false;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function descendJson(field: string, before: unknown, after: unknown): AuditChange[] {
  const b = isRecord(before) ? before : {};
  const a = isRecord(after) ? after : {};
  const keys = new Set([...Object.keys(b), ...Object.keys(a)]);
  const out: AuditChange[] = [];
  for (const k of keys) {
    const bv = b[k];
    const av = a[k];
    if (JSON.stringify(bv) === JSON.stringify(av)) continue;
    const change: AuditChange = { field: `${field}.${k}` };
    if (bv !== undefined) change.before = bv;
    if (av !== undefined) change.after = av;
    out.push(change);
  }
  return out;
}

export function computeDiff(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  resource?: string
): AuditChange[] {
  if (!before && !after) return [];

  if (!before) {
    // CREATE — all populated after fields (skip null/undefined/empty strings
    // since an unset field on create is noise, not a meaningful change).
    const out: AuditChange[] = [];
    for (const [field, value] of Object.entries(after!)) {
      if (isHiddenField(field, resource)) continue;
      if (value === null || value === undefined || value === "") continue;
      if (isFlatJsonField(resource, field) && isRecord(value)) {
        out.push(...descendJson(field, undefined, value));
      } else {
        out.push({ field, after: value });
      }
    }
    return out;
  }

  if (!after) {
    // DELETE — all before fields
    const out: AuditChange[] = [];
    for (const [field, value] of Object.entries(before)) {
      if (isHiddenField(field, resource)) continue;
      if (isFlatJsonField(resource, field) && isRecord(value)) {
        out.push(...descendJson(field, value, undefined));
      } else {
        out.push({ field, before: value });
      }
    }
    return out;
  }

  // UPDATE — changed fields only
  const allKeys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const changes: AuditChange[] = [];

  for (const field of allKeys) {
    if (isHiddenField(field, resource)) continue;
    const b = before[field];
    const a = after[field];
    if (JSON.stringify(b) !== JSON.stringify(a)) {
      if (isFlatJsonField(resource, field)) {
        changes.push(...descendJson(field, b, a));
      } else {
        changes.push({ field, before: b, after: a });
      }
    }
  }

  return changes;
}

/**
 * Audit entry written from inside an existing transaction.
 * Mirrors the actor-attributed shape `audited()` writes.
 */
export interface TxAuditEntry {
  householdId: string;
  actorId: string;
  actorName: string;
  ipAddress?: string;
  userAgent?: string;
  action: string;
  resource: string;
  resourceId: string;
  metadata?: Prisma.InputJsonValue;
  changes?: AuditChange[];
}

/**
 * Write an audit row inside an existing transaction so it commits atomically
 * with the mutation it describes. Use this (never `tx.auditLog.create`) when a
 * service manages its own transaction; for simple mutations prefer `audited()`,
 * and for mutationless events use `auditEvent()`.
 */
export async function auditEventTx(
  tx: Prisma.TransactionClient,
  entry: TxAuditEntry
): Promise<void> {
  if (!entry.resourceId) {
    // Throwing rolls the surrounding transaction back: an audit row must name
    // the row it describes. For creates, resolve the id from the insert.
    throw new Error(`Audit ${entry.action}: resourceId is empty`);
  }
  const { changes, ...rest } = entry;
  await tx.auditLog.create({
    data: {
      ...rest,
      // AuditChange values are JSON-safe by construction (computeDiff reads
      // them off Prisma rows), but `unknown` doesn't satisfy InputJsonValue.
      ...(changes !== undefined ? { changes: changes as unknown as Prisma.InputJsonValue } : {}),
    },
  });
}

/**
 * Write several audit rows inside an existing transaction in one insert, for a
 * batch mutation that audits one row per changed record. Same rules as
 * `auditEventTx`: every entry must name the row it describes.
 */
export async function auditEventsTx(
  tx: Prisma.TransactionClient,
  entries: TxAuditEntry[]
): Promise<void> {
  if (entries.length === 0) return;
  for (const entry of entries) {
    if (!entry.resourceId) throw new Error(`Audit ${entry.action}: resourceId is empty`);
  }
  await tx.auditLog.createMany({
    data: entries.map(({ changes, ...rest }) => ({
      ...rest,
      ...(changes !== undefined ? { changes: changes as unknown as Prisma.InputJsonValue } : {}),
    })),
  });
}

export type AuditedParams<T> = {
  db: PrismaClient;
  /** Who acted, and in which household. Required: no mutation is audited anonymously. */
  ctx: ActorCtx;
  action: string;
  resource: string;
  /**
   * The affected row's id. For a create, pass a function that reads the id off
   * the mutation's result, e.g. `(created) => created.id`.
   */
  resourceId: string | ((after: T) => string);
  beforeFetch: (tx: PrismaClient) => Promise<Record<string, unknown> | null>;
  mutation: (tx: PrismaClient) => Promise<T>;
  /**
   * The mutation removes the row. Its result (the deleted row) is then not
   * diffed as an "after" state, so the audit row records the removed fields.
   */
  deletes?: boolean;
};

export async function audited<T>({
  db,
  ctx,
  action,
  resource,
  resourceId,
  beforeFetch,
  mutation,
  deletes = false,
}: AuditedParams<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    const beforeState = await beforeFetch(tx as unknown as PrismaClient);
    const result = await mutation(tx as unknown as PrismaClient);

    const afterState =
      !deletes && result !== null && typeof result === "object" && !Array.isArray(result)
        ? (result as Record<string, unknown>)
        : null;

    const changes = computeDiff(beforeState, afterState, resource);

    const resolvedResourceId = typeof resourceId === "function" ? resourceId(result) : resourceId;

    await auditEventTx(tx, {
      householdId: ctx.householdId,
      actorId: ctx.actorId,
      actorName: ctx.actorName,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      action,
      resource,
      resourceId: resolvedResourceId,
      changes,
    });

    return result;
  });
}
