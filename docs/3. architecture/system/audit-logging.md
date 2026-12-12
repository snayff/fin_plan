# Audit Logging

Every change to household data, and every security-relevant event that changes nothing (login, logout, token refresh), writes a row to the `AuditLog` table. Owners and admins can read their household's rows through `GET /api/audit-log`.

**Source:** `apps/backend/src/services/audit.service.ts`

## Three Writers

| Helper                    | Use                                                                                                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `audited()`               | A mutation. Runs the mutation and the audit write in one transaction, with a before/after diff.                                                                        |
| `auditEventTx(tx, entry)` | A service that manages its own transaction. Writes the audit row on that transaction, so it commits with the change.                                                   |
| `auditEvent(entry)`       | A mutationless event (login attempts, logout, refresh, password-reset request). Retries once on a transient database error, then logs a redacted payload and rethrows. |

Never call `auditLog.create` directly, on `prisma` or on a transaction client. An ESLint `no-restricted-syntax` rule in `apps/backend/eslint.config.js` blocks it everywhere except `audit.service.ts` (tests are exempt so they can mock it).

## Rule: Every Mutation Must Be Audited

Routes build the audit context with `actorCtx(req)` and pass it to the service. The context is a required parameter of every service method that mutates, so type-check catches a route that forgets it. The service wraps the write in `audited()`:

```typescript
import { audited, type ActorCtx } from "../audit.service";

export async function updateCommittedItem(
  householdId: string,
  id: string,
  data: Update,
  ctx: ActorCtx
) {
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
- **`resourceId`** is the affected row's id. For a create, pass a function of the mutation's result, such as `(created: { id: string }) => created.id`. An empty id throws and rolls the mutation back.
- **`deletes: true`** marks a mutation that removes the row. Without it, a mutation that returns the deleted row is diffed against itself and records no changes. A mutation that returns `null` needs no flag.

## How `audited()` Works

1. Opens a Prisma transaction.
2. Fetches the "before" state via `beforeFetch` (return `null` for a create).
3. Runs the mutation.
4. Computes a field-level diff with `computeDiff(before, after, resource)`: every populated field for a create, every field for a delete (a `null` result, or `deletes: true`), and only changed fields for an update.
5. Writes the row through `auditEventTx`: action, resource, resource id, actor, IP, user agent, and the diff in the `changes` column.
6. Returns the mutation's result.

## Transactions

A service operation that writes more than once runs every write, and its audit row, in one transaction: inside the `audited()` mutation, or in its own `prisma.$transaction` with `auditEventTx`. A helper called inside a transaction takes the transaction client (`tx`) and uses it for reads as well as writes. A read on the global `prisma` client from inside a transaction waits for a second pool connection while holding the first.

## Actor Context

**Source:** `apps/backend/src/lib/actor-ctx.ts`

| Helper                          | Returns                                                 | Use                                                                                        |
| ------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `actorCtx(req)`                 | `ActorCtx` for the active household (`req.householdId`) | Routes behind `authMiddleware`                                                             |
| `actorCtxFor(req, householdId)` | `ActorCtx` for a named household                        | Switch, rename, leave and join, after the caller's membership of that household is checked |
| `actorIdentity(req)`            | Actor without a household                               | Routes behind `userOnlyAuth` that act on the user                                          |

An `ActorCtx` carries `householdId`, `actorId` (`req.user.userId`), `actorName` (`req.user.name`), `ipAddress` (`req.ip`) and `userAgent`. Each helper throws `AuthenticationError` if the auth middleware has not run.

## Hidden Fields

Some fields never appear in the `changes` diff:

- **System fields**, on every resource: `id`, `householdId`, `createdAt`, `updatedAt`, `sortOrder`, `lastReviewedAt`, `subcategoryId`, `yearAdded`.
- **Secrets and personal data**: `password`, `passwordHash`, `email`, `token`, `refreshToken`, `tokenHash`, `twoFactorSecret`, `twoFactorBackupCodes`, `twoFactorEnabled`.
- **Per-resource fields** the user does not drive directly, listed in `RESOURCE_FIELD_DENYLIST` (for example `isPlannerOwned` on committed and discretionary items).

These are the `SYSTEM_FIELDS` and `RESOURCE_FIELD_DENYLIST` sets in the audit service. If you add a sensitive field to the schema, add it to `SYSTEM_FIELDS`.

Events written with `auditEvent()` carry no diff, so nothing filters them: never put personal data in their `metadata`. A failed sign-in (`LOGIN_FAILED`) and a password-reset request (`PASSWORD_RESET_REQUEST`) never store the email that was entered; when it matches an account, the row carries that account's `userId` instead.

## Retention

Audit rows are kept for **180 days** (`RETENTION_DAYS` in `apps/backend/src/services/retention.service.ts`). `startRetentionJob`, started from `buildApp()`, deletes older rows 60 seconds after boot and then once a day. The same pass deletes expired refresh tokens; one purge failing is logged and does not stop the other. The IP address and user agent go with the row.
