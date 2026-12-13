# Architecture (Current State)

Last updated: 2026-12-07

This document describes the architecture as implemented in the repository today. Where it and the code disagree, the code is right: fix this doc.

## 1) Monorepo Structure

The project is a Bun + Turborepo monorepo:

- `apps/backend` — Fastify + Prisma REST API
- `apps/frontend` — React + Vite single-page app
- `packages/shared` (`@finplan/shared`) — Zod schemas, inferred TypeScript types and small pure helpers, imported by both apps
- `docs` — design, architecture, planning and built-feature documentation

### Why this matters

- request and response contracts are defined once and imported by both apps
- build, test and lint run through root `bun run` scripts and Turbo
- product apps stay separate from shared platform code

---

## 2) Backend Architecture

### Stack

- Runtime and tooling: **Bun**
- Framework: **Fastify**
- Database access: **Prisma** + PostgreSQL
- Validation: **Zod**, mostly via schemas from `@finplan/shared`
- Auth: JWT access tokens (Bearer) + rotating refresh tokens in an httpOnly cookie, with CSRF protection on the state-changing auth routes. See [auth-session-lifecycle.md](auth-session-lifecycle.md).
- Email: `nodemailer` over SMTP (`src/utils/mailer.ts`), used for password-reset email

### Layering Pattern

1. **Routes layer** (`src/routes`)
   - HTTP concerns only: each route is registered with `defineRoute` from its `apiContract` key, which parses params, query and body with the contract's schemas; the handler adds the auth preHandler, calls one service, shape the reply and status code, and set or clear cookies
   - no Prisma calls and no business rules; the only checks left in routes are role gates (`assertOwnerOrAdmin`) that apply before any work starts
   - build the audit context with `actorCtx(req)` and pass it to the service
   - side effects that wrap every request of a plugin stay as route hooks (the waterfall snapshot baseline), because `snapshot.service` depends on the waterfall service
2. **Service layer** (`src/services`, `src/services/waterfall/`)
   - business logic, household scoping and ownership checks
   - transaction boundaries (`prisma.$transaction`, or `audited()` for audited mutations)
   - multi-step request flows that span several services live in flow services: `auth-flow.service.ts` (register, login, refresh, logout, password change and reset, with their audit events) and `invite-flow.service.ts` (invite lookup and accept)
   - waterfall: one implementation per operation and tier (`waterfall/income.crud.ts`, `committed.crud.ts`, `discretionary.crud.ts`). Yearly bills are committed items with `spendType: "yearly"`; savings allocations are discretionary items in the Savings subcategory, and moving one out of Savings clears its `linkedAccountId`. Amount periods live in `waterfall/periods.ts`; deleting an item's last period deletes the item
3. **Cross-cutting** (`src/middleware`, `src/lib`, `src/utils`, `src/config`)
   - `middleware/auth.middleware.ts` — `authMiddleware` and `userOnlyAuth`
   - `middleware/errorHandler.ts` — the global error handler
   - `services/authorisation.ts` — household membership and role guards
   - `services/ownership.ts` — `assertOwned` and related scoping guards
   - `services/audit.service.ts` — `audited()`, `auditEventTx()`, `auditEvent()`
   - `lib/actor-ctx.ts` — audit context from the request
   - `lib/session-reply.ts` — sets the refresh cookie and sends the session body
   - `utils/errors.ts` — the error class hierarchy
   - `config/env.ts` — environment schema, validated at boot

### API Style

- REST endpoints under `/api/*`, plus `GET /health`
- 15 route plugins are registered in `src/app.ts` (`buildApp()`); `routes/households.ts` also registers the export/import routes
- every non-public route has `authMiddleware` (active-household scoped) or `userOnlyAuth` (user scoped) as its `preHandler`. See [authorisation-model.md](authorisation-model.md) for the rules and the list of public routes.
- request validation: every params, query and body schema comes from `packages/shared/src/schemas/` — routes never declare their own Zod schemas
- response bodies: one envelope everywhere. A route returns the resource, list or result itself, never wrapped in a named object (`GET /api/auth/me` returns the user, `GET /api/households` returns the membership list). Results with more than one part are plain objects (`{ user, accessToken }` for a new session and for a refresh). Response schemas are in `packages/shared/src/schemas/responses.ts`. Errors use `{ error: { message, code } }`; see [error-handling.md](error-handling.md).

#### Success Status Codes

The routes layer owns the success status code. Errors are thrown, never sent inline; see [error-handling.md](error-handling.md). New routes follow this rule:

| Code | When                                                                    |
| ---- | ----------------------------------------------------------------------- |
| 201  | Resource **created** — return the created resource in the body          |
| 204  | **Delete** (and other body-less mutations) — `reply.status(204).send()` |
| 200  | **Upsert**, **bulk** writes, and all reads — return the result body     |

Notes:

- A create that the client treats as idempotent (upsert) returns **200**, not 201, because the row may already have existed.
- 204 responses send **no body**. If a delete needs to return data (for example a cascade summary), it is a 200, not a 204.
- Mutations with nothing to return (logout, password change, forgot and reset password, household switch and leave, member and invite removal, subcategory reset) are 204s.

### Server Plugins and Background Jobs

`buildApp()` in `src/app.ts` registers, in order:

- the global error handler
- CORS (origins from `CORS_ORIGIN`, credentials allowed)
- cookies (signed, httpOnly, `sameSite: strict`, `secure` in production)
- CSRF protection (`@fastify/csrf-protection`)
- Helmet (CSP on in production)
- response compression (brotli/gzip above 1 KB)
- global rate limiting via `@fastify/rate-limit`, when `RATE_LIMIT_ENABLED` is on: `RATE_LIMIT_MAX` requests (default 500) per `RATE_LIMIT_TIME_WINDOW` (default 15 minutes), keyed per user when a valid Bearer token is present and per IP otherwise. Counters live in Redis when `RATE_LIMIT_REDIS_URL` is set, or in memory otherwise. Auth routes add tighter per-route limits.

It also starts two background jobs: the retention pass (`startRetentionJob` in `services/retention.service.ts`: deletes audit rows older than 180 days and refresh tokens past their idle or absolute expiry, 60 seconds after boot and then daily; see [audit-logging.md](audit-logging.md)) and expired access-token blacklist cleanup (`startRevocationCleanup`).

`src/server.ts` builds the app and listens. At start-up it warns if SMTP is not configured in production. A partial SMTP configuration fails the env validation at boot.

### Money and Dates

- Money is a JavaScript `number` in pounds. Computed values are rounded once, at the output, with `toGBP` from `@finplan/shared` (2 decimal places). A move to integer pence is planned in `docs/4. planning/_future/pence-integer-arithmetic/`.
- Day-based calculations work in UTC calendar days. The cashflow projection cuts every input date to its UTC day (`utcDay` in `cashflow.service.ts`); snapshots key on the UTC date (`utcDateKey` in `snapshot.service.ts`).
- Assets, cashflow and forecast share one module for holdings (`services/holdings.ts`): the latest-balance query (newest date, then newest entry on that date), the household's growth rates with their defaults, an account's or asset's effective rate, and the monthly contribution from linked discretionary items. Neither view keeps its own copy, so they cannot disagree on a balance, a rate or a disposal's proceeds.

### Snapshots and sparklines

The Overview's sparklines are the stored daily history plus a point for today computed from the live figures, so any change shows at once whichever part of the plan it touched. History is written by the financial summary (`snapshotService.getFinancialSummary`), at most once per household per UTC day: the first load of a day stores the live figures as that day's auto-snapshot. Mutations never rebuild a snapshot. The sparkline read selects only the totals columns, never the payload. The first waterfall mutation also writes a baseline (`auto:init`), and the first waterfall-summary load on 1 January writes a named yearly snapshot.

### Data Model

The Prisma schema (`apps/backend/prisma/schema.prisma`) holds these domains:

- **Users and auth:** `User`, `RefreshToken`, `RevokedAccessToken`, `AuditLog`
- **Households:** `Household`, `Member` (role `owner`, `admin` or `member`), `HouseholdInvite`, `HouseholdSettings`
- **Waterfall:** `IncomeSource`, `CommittedItem`, `DiscretionaryItem`, `Subcategory`, and `ItemAmountPeriod` (dated amount periods for those items, which are also each item's amount history). All three item types share one `Frequency` enum (`monthly`, `weekly`, `quarterly`, `yearly`, `one_off`): income carries it as `frequency`, committed and discretionary items as `spendType`. Once a year is always `yearly`; income said `annual` until migration `20261211000000_unify_frequency`.
- **Assets and accounts:** `Asset` + `AssetBalance`, `Account` + `AccountBalance`
- **Gift budgets:** `PlannerYearBudget` (the gift budget per year)
- **Gifts:** `GiftPlannerSettings`, `GiftPerson`, `GiftEvent`, `GiftAllocation`, `GiftRolloverDismissal`
- **History:** `Snapshot` (the full payload, plus the five summary totals in their own columns for the Overview sparklines)

Retired and awaiting a drop migration: `WaterfallHistory`, `PurchaseItem` (and `PlannerYearBudget.purchaseBudget`), `ReviewSession` and `ImportBackup`. They are still in the schema, but nothing reads or writes them.

There are no transaction, category, budget, liability or goal models.

### Sync

There is no sync layer. The frontend talks to the REST API over HTTP only: no WebSocket routes, no local-first database and no offline mode.

---

## 3) Frontend Architecture

### Stack

- React 18 + TypeScript + Vite, routing with `react-router-dom`
- Styling: Tailwind with Radix UI primitives (shadcn/ui patterns); design tokens and rules in `docs/2. design/design-system.md`
- Server state: TanStack Query
- Client state: Zustand (`src/stores/authStore.ts`)
- Charts: Recharts and `d3-shape`; motion with `framer-motion`; drag and drop with `@dnd-kit`; the command palette with `cmdk`
- API transport: `api()` over the shared `apiClient` (`src/lib/api.ts`), typed from the shared API contract

### Frontend Patterns

- `api(key, { params, query, body })` calls a route by its key in the shared `apiContract` ([api-contract.md](../testing/api-contract.md)). There is no per-domain service layer.
- `src/hooks/*` wrap those calls in TanStack Query hooks; query keys come from `src/hooks/queryKeys.ts`
- `src/pages/*`, `src/components/*` and `src/features/*` hold the UI, organised by feature
- `src/lib/api.ts` handles, in one place:
  - cookies and credentials
  - fetching and caching the CSRF token
  - attaching the access token
  - refreshing the access token before it expires and retrying once on a 401

### Cache Invalidation Convention

Mutations invalidate the query keys that depend on them when they succeed. Value-changing waterfall and asset mutations use the shared helpers in `src/hooks/invalidation.ts` (`invalidateWaterfallDependents`, `invalidateAssetDependents`), so the summary, forecast and cashflow caches refresh together:

```ts
useMutation({
  mutationFn: (data) => waterfallService.updateCommitted(id, data),
  onSuccess: () => invalidateWaterfallDependents(queryClient),
});
```

A few small mutations update the cache optimistically in `onMutate` and roll back in `onError`: confirming an item, asset or account, gift allocations and gift mode, cashflow account linking, and member role changes. They still invalidate on settle, so the UI always ends on server-confirmed data.

### Frontend Validation Pattern

See [../patterns/form-validation.md](../patterns/form-validation.md). Forms check their fields before calling `mutation.mutate()` and show the error inline, next to the field; API errors surface as a toast through `showError` in the hook's `onError`. The backend validates every request body against the shared Zod schema.

---

## 4) Shared Contract Pattern

`packages/shared` is the single source of truth for API contracts:

- request schemas per domain in `src/schemas/*.schemas.ts` (auth, household, waterfall, assets, cashflow, forecast, gifts, settings, search, export-import, audit)
- response schemas in `src/schemas/responses.ts`, which are strict allowlists of the fields a response may carry
- schema-derived TypeScript types, exported for both apps. Update schemas are derived from the create schema's fields (`.omit()`, `.partial()`), never written out a second time
- enums (`WaterfallTierEnum`, `FrequencyEnum`, `HouseholdRoleEnum`, `assetTypeSchema` and so on) with their label maps (`FREQUENCY_LABELS`, `INCOME_TYPE_LABELS` …) and shared constants (length limits, `NEW_PASSWORD_MIN`, `SETTINGS_DEFAULTS`). Lists of values come from an enum's `.options`, not a literal array
- pure helpers in `src/utils/` (`toGBP`, compound growth, frequency conversion, date stepping, and the waterfall totals: `sumMonthly`, `committedTotal`, `computeSurplus`). A waterfall total sums the items' unrounded monthly amounts and rounds once, so both apps show the same figure

The household export is versioned (`schemaVersion`, currently 3). Exports are written and checked with `householdExportSchema`. Imports parse with `householdImportSchema`, which first upgrades a file from an older supported version (version 2: income `frequency: "annual"` becomes `"yearly"`), so old export files keep importing. Bump the version, and add an upgrade step, whenever an export written now would not parse as before.

The backend validates requests with these schemas and does not re-check a rule a schema already enforces; the frontend validates forms with the same ones. The package declares `"sideEffects": false`, so a bundle keeps only the exports it uses: nothing in it may run code at import time.

---

## 5) Architectural Conventions Used Today

1. **Route thin, service thick**
2. **Schema-first validation with the shared package**
3. **Household scoping from middleware only.** Services receive `req.householdId!`, never a household id from the URL or body, and check ownership with `assertOwned`.
4. **Audited mutations.** Every write goes through `audited()` or `auditEventTx()`.
5. **Database transactions for multi-step writes**
6. **Centralised cross-cutting concerns** (auth, authorisation, errors, audit, API token handling)
7. **Client-side checks before mutating.** Forms validate their input before calling a mutation (see Frontend Validation Pattern in section 3); the server stays the authority.
