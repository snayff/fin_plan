# Authorisation Model

Three-layer zero-trust authorisation. Every data request passes through all three layers before any response is returned.

## Layer 1: Auth Middleware

Runs as `preHandler` on every protected route (`authMiddleware`).

1. Extract and verify JWT from `Authorization: Bearer <token>` header (verified once per request; the rate-limit key generator reuses the result).
2. In parallel: check the token JTI against the persisted denylist (revoked tokens), and load the user with their memberships in one query.
3. Resolve `activeHouseholdId` from the user record.
4. **Zero Trust check:** Verify user is still a member of the active household using the memberships just loaded. If the pointer is null or stale, repair it to the earliest remaining membership (or null if there is none) and reject this request, so a request never silently lands in a different household.
5. Attach `request.user` (userId, email, name, role) and `request.householdId` to the request.

The user-scoped variant (`userOnlyAuth`) runs steps 1–2, repairs a null or stale pointer the same way, and never rejects for lack of a household. Use it for routes that act on the user rather than a household: `/auth/me`, logout, change-password, sessions, listing/creating households, switch, rename, leave, and invite join. A user with no household (just registered, or whose households were all deleted) must always be able to reach these.

**Source:** `apps/backend/src/middleware/auth.middleware.ts`

## Layer 2: Route Handler

1. Validate request body/params/query with Zod schemas.
2. Pass `req.householdId!` (set by middleware) to the service layer.
3. **Never accept `householdId` from URL params or request body for data scoping.** The middleware-resolved value is the only trusted source.

### `/households/:id` routes

The URL id is treated one of two ways:

- **Active-household routes** (details, delete, invite, members, invites, member roles, member profiles) use `authMiddleware`, call `assertActiveHousehold(id, req.householdId)` (404 on mismatch), and pass `req.householdId` to the service.
- **Target routes** (switch, rename, leave) name a household the caller acts on, active or not. They use `userOnlyAuth`; the service checks membership of that household with `requireMembership`/`requireOwnerOrAdmin` (404 for "not found" and "not a member" alike), and the audit context is `actorCtxFor(req, id)` so the row lands in that household.

## Authorisation Module

`apps/backend/src/services/authorisation.ts` is the one place that decides whether a user may act on a household. Routes and services call it rather than querying `member` and comparing roles inline:

| Guard                                                  | Use                                                |
| ------------------------------------------------------ | -------------------------------------------------- |
| `assertActiveHousehold(urlId, req.householdId)`        | URL id must be the active household; 404 otherwise |
| `assertRole(role, roles)` / `assertOwnerOrAdmin(role)` | Role already resolved by `authMiddleware`          |
| `requireMembership(householdId, userId)`               | Loads the membership; 404 for a non-member         |
| `requireRole(householdId, userId, roles)`              | Membership (404) then role (403)                   |
| `requireOwner` / `requireOwnerOrAdmin`                 | `requireRole` with `OWNER_ONLY` / `OWNER_OR_ADMIN` |

Capability matrix: an admin may make every household-level change except deleting, exporting or overwriting (importing into) the household, which stay owner-only.

A member without the required role gets `AuthorizationError` (403): they already know the household exists, so this reveals nothing.

## Layer 3: Service

1. Fetch the target resource by ID.
2. Call `assertOwned(item, householdId, label)` before any mutation. This checks both existence and ownership in a single guard.
3. Wrap mutations in `audited()` with `actorCtx(req)` for audit logging.

**Source:** `apps/backend/src/services/ownership.ts` (`assertOwned` and the related scoping guards, used by the waterfall, gifts and planner services)

## Error Masking

`assertOwned` throws `NotFoundError` for both "not found" and "not owned" cases. This prevents an unauthorised caller from discovering whether a resource exists.

```typescript
function assertOwned(item: { householdId: string } | null, householdId: string, label: string) {
  if (!item) throw new NotFoundError(`${label} not found`);
  if (item.householdId !== householdId) throw new NotFoundError(`${label} not found`);
}
```

Never use `AuthorizationError` for resource ownership checks — that would leak existence information.

## Public Endpoints

These routes do **not** require `authMiddleware`:

- `GET /health` — healthcheck (pings the database)
- `GET /api/auth/csrf-token` — CSRF token issuance
- `POST /api/auth/register` — registration
- `POST /api/auth/login` — login
- `POST /api/auth/refresh` — token refresh (uses the httpOnly refresh cookie, not Bearer)
- `POST /api/auth/forgot-password` — request a password-reset email
- `POST /api/auth/reset-password` — set a new password with a reset token
- `GET /api/auth/invite/:token` — validate an invite and show its landing page
- `POST /api/auth/invite/:token/accept` — create an account from an invite and sign it in

The state-changing public routes (register, login, refresh, forgot/reset password, invite accept) carry CSRF protection and a per-route rate limit, defined beside each route in `auth.routes.ts` and `invite.ts`.

Every other route **must** include `authMiddleware` (or `userOnlyAuth`) in its `preHandler` array.

## Hardening Consideration

Auth middleware is applied per-route via `preHandler`. `apps/backend/src/test/route-auth.test.ts` walks the registered route table and fails if any route other than the public endpoints above does not run `authMiddleware` or `userOnlyAuth` first, so a route that forgets its auth cannot pass CI. Its allowlist mirrors the list above: a new public route must be added to both. A global `onRequest` hook with an explicit opt-out would enforce the same rule at runtime; it is not implemented.
