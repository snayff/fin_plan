# SEC — Security

See `docs/3. architecture/rulebook.md` for the entry format and enforcement values. The model behind these rules: `docs/3. architecture/system/authorisation-model.md` (including the list of public routes), `audit-logging.md` and `data-privacy.md`.

### SEC-001 — Every route is authenticated unless it is listed as public

- **Rule:** Every new route uses `authMiddleware` (active-household scoped) or `userOnlyAuth` (user scoped, for example logout, sessions, switching household) in `preHandler`, unless it is explicitly public. Public routes are listed in `authorisation-model.md`.
- **Why:** A route added without a guard is open to anyone.
- **Applies to:** backend
- **Enforcement:** reviewed (`/verify-implementation` security review).

### SEC-002 — One authorisation module

- **Rule:** Household membership and role checks go through `apps/backend/src/services/authorisation.ts` (`assertActiveHousehold`, `requireMembership`, `requireOwner`, `requireOwnerOrAdmin`, `assertOwnerOrAdmin`). Never query `member` and compare roles inline.
- **Why:** Authorisation scattered across handlers diverges, and a fix has to be found in each copy.
- **Applies to:** backend
- **Enforcement:** reviewed.

### SEC-003 — `householdId` comes from the middleware only

- **Rule:** Never accept `householdId` from URL params (or the body) to scope data. Always use `req.householdId!`.
- **Why:** A caller-supplied tenant ID is a cross-household data leak waiting for a typo.
- **Applies to:** backend
- **Enforcement:** reviewed.

### SEC-004 — Throw errors, don't build error replies inline

- **Rule:** Use the error class hierarchy (`NotFoundError`, `AuthenticationError` and the rest), never `reply.status().send()` for errors.
- **Why:** One handler shapes every error response; hand-built replies differ in shape and can leak detail.
- **Applies to:** backend
- **Enforcement:** reviewed. See `error-handling.md`.

### SEC-005 — Every mutation is audited

- **Rule:** Wrap mutations in `audited()` with `actorCtx(req)`. Inside a transaction a service already manages, use `auditEventTx(tx, …)`. For mutationless events (login attempts, logout, refresh) use `auditEvent()` from `audit.service.ts`. Never call `auditLog.create` directly, on `prisma` or on a transaction client.
- **Why:** An action that is not in the audit log did not happen as far as an investigation can tell.
- **Applies to:** backend
- **Enforcement:** automated for the direct-call ban (ESLint); reviewed for wrapping every mutation. See `audit-logging.md`.

### SEC-006 — No `any` in security paths

- **Rule:** Auth middleware, token handling and the API client are fully typed, with no `any`.
- **Why:** An untyped value in these paths is where a wrong shape becomes a bypass.
- **Applies to:** backend, frontend
- **Enforcement:** reviewed. See `type-safety-policy.md`.

### SEC-007 — Auth errors don't reveal whether an account exists

- **Rule:** Login and register errors use generic messages and never reveal whether an account exists.
- **Why:** Account enumeration is the first step of credential attacks.
- **Applies to:** backend
- **Enforcement:** reviewed.

### SEC-008 — Not found and not owned look the same

- **Rule:** Use `NotFoundError` for both "not found" and "not owned". Never reveal a resource's existence to an unauthorised caller.
- **Why:** A distinct "forbidden" tells an attacker the resource exists.
- **Applies to:** backend
- **Enforcement:** reviewed.

### SEC-009 — No real personal data in the repository

- **Rule:** The repo is public. Never commit a real name, personal email or production domain, including in test fixtures and HTML mockups. Use placeholders (`Jane Smith`, `jane@example.com`, `test@test.com`, `example.com`). Real values to catch go in the private denylist (the `PRIVACY_DENYLIST` secret or the gitignored `scripts/privacy-denylist.local.txt`), never in the repo.
- **Why:** Anything committed is public and cached; deleting it later does not recall it.
- **Applies to:** all
- **Enforcement:** automated (`bun run privacy:check`, in pre-commit and CI). Policy: `issue-workflow.md` → Privacy rules.
