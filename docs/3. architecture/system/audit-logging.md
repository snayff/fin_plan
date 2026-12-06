# Audit Logging

Every change to household data, and every security-relevant event that changes nothing (login, logout, token refresh), writes a row to the `AuditLog` table. Owners and admins can read their household's rows through `GET /api/audit-log`.

**Source:** `apps/backend/src/services/audit.service.ts`

## Three Writers

| Helper | Use |
| --- | --- |
| `audited()` | A mutation. Runs the mutation and the audit write in one transaction, with a before/after diff. |
| `auditEventTx(tx, entry)` | A service that manages its own transaction. Writes the audit row on that transaction, so it commits with the change. |
| `auditEvent(entry)` | A mutationless event (login attempts, logout, refresh, password-reset request). Retries once on a transient database error, then logs a redacted payload and rethrows. |

Never call `auditLog.create` directly, on `prisma` or on a transaction client. An ESLint `no-restricted-syntax` rule in `apps/backend/eslint.config.js` blocks it everywhere except `audit.service.ts` (tests are exempt so they can mock it).

## Rule: Every Mutation Must Be Audited

Routes build the audit context with `actorCtx(req)` and pass it to the service. The service wraps the write in `audited()`:

```typescript
import { audited, type ActorCtx } from "../audit.service";

export async function updateCommittedItem(householdId: string, id: string, data: Update, ctx: ActorCtx) {
  return audited({
    db: prisma,
    ctx,
    action: "UPDATE_COMMITTED_ITEM",
    resource: "committed-item",
    resourceId: id,
    beforeFetch: (tx) => tx.committedItem.findUnique({ where: { id } }),
    mutation: (tx) => tx.committedItem.update({ where: { id }, data }),
  });
}
```

- **`action`** names come from `AuditAction` in `packages/shared/src/schemas/audit.schemas.ts`, the single list of action names (a drift test keeps each value equal to its key).
- **`resource`** is a kebab-case slug from `ResourceSlugEnum` in the same file (`committed-item`, `income-source`, `item-period`, …).
- **`resourceId`** may be a function of the mutation's result, for creates where the id is not known up front.

## How `audited()` Works

1. Opens a Prisma transaction.
2. Fetches the "before" state via `beforeFetch` (return `null` for a create).
3. Runs the mutation.
4. Computes a field-level diff with `computeDiff(before, after, resource)`: every populated field for a create, every field for a delete, and only changed fields for an update.
5. Writes the row through `auditEventTx`: action, resource, resource id, actor, IP, user agent, and the diff in the `changes` column.
6. Returns the mutation's result.

## Actor Context

**Source:** `apps/backend/src/lib/actor-ctx.ts`

| Helper | Returns | Use |
| --- | --- | --- |
| `actorCtx(req)` | `ActorCtx` for the active household (`req.householdId`) | Routes behind `authMiddleware` |
| `actorCtxFor(req, householdId)` | `ActorCtx` for a named household | Switch, rename, leave and join, after the caller's membership of that household is checked |
| `actorIdentity(req)` | Actor without a household | Routes behind `userOnlyAuth` that act on the user |

An `ActorCtx` carries `householdId`, `actorId` (`req.user.userId`), `actorName` (`req.user.name`), `ipAddress` (`req.ip`) and `userAgent`. Each helper throws `AuthenticationError` if the auth middleware has not run.

## Hidden Fields

Some fields never appear in the `changes` diff:

- **System fields**, on every resource: `id`, `householdId`, `createdAt`, `updatedAt`, `sortOrder`, `lastReviewedAt`, `subcategoryId`, `yearAdded`.
- **Secrets and personal data**: `password`, `passwordHash`, `email`, `token`, `refreshToken`, `tokenHash`, `twoFactorSecret`, `twoFactorBackupCodes`, `twoFactorEnabled`.
- **Per-resource fields** the user does not drive directly, listed in `RESOURCE_FIELD_DENYLIST` (for example `isPlannerOwned` on committed and discretionary items).

These are the `SYSTEM_FIELDS` and `RESOURCE_FIELD_DENYLIST` sets in the audit service. If you add a sensitive field to the schema, add it to `SYSTEM_FIELDS`.

## Retention

Audit rows are kept for **180 days** (`RETENTION_DAYS` in `apps/backend/src/services/retention.service.ts`). `startRetentionJob`, started from `buildApp()`, deletes older rows 60 seconds after boot and then once a day. The IP address and user agent go with the row.
