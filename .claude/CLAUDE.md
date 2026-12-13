# finplan — Claude Code Context

Household financial planning SaaS built around a **Waterfall** model: income → committed spend → discretionary spend → surplus. Multi-member households, forecasting and cashflow, gifts, and asset/account tracking. Goals is a planned page only; there are no liability models.

Full-stack TypeScript monorepo: Fastify REST backend + React/Vite frontend + shared Zod schemas. Work branches off `stage` (see Git Workflow). Current-state architecture: `docs/3. architecture/system/architecture.md`.

---

## Git Workflow

Two long-lived branches:

- **`main`** — production. Reflects the code deployed to Coolify, which clones it on every deploy. Protected; never delete it.
- **`stage`** — the default branch. Features that are ready, in preparation for release to `main`.

Flow: feature branch → `stage` by **squash merge** (prove it stable with local test runs first) → `main` by **merge commit** (release PR). The "Protect Main" ruleset allows only merge commits into `main`.

- **Always work on feature branches in worktrees.** Never commit directly to `main`. Direct commits to `stage` are permitted only for hotfixes; for all other work, branch off and PR in.
- Before starting work, verify the current branch with `git branch --show-current`.
- When opening PRs, target `stage` by default — never `main` unless explicitly instructed (releases only).
- **Never open a PR with `main` as its head branch** (e.g. to sync a release back into `stage`); auto-delete-head-branches would remove it. Cut a temporary branch instead — see `docs/3. architecture/system/deployment.md`.

---

## Issue Workflow

Work is tracked on GitHub issues. Full reference: `docs/3. architecture/issue-workflow.md` (single source of truth for ticket structure).

- **Three tracks:** `feature` (full pipeline: Design → Spec → Plan → Build → Verify), `enhancement` (small improvement, implement directly), and `bug` (defect fix, implement directly). `a11y` and `documentation` are domain tags layered on top. Stage is tracked by the **checklist in the issue body**; `ready-to-build` is auto-managed by `.github/workflows/ticket-labels.yml`.
- **Create tickets** with `/create-new-ticket` (or the UI issue forms) — never ad hoc; structure must match the canonical anatomy.
- **Advance tickets** with `/progress-ticket <N>` — runs the next stage and does the bookkeeping.
- **Public repo:** never put personal/financial/infra detail in issues or generated docs. Security weaknesses go to **private Security Advisories**, never public issues.

---

## Code Quality

- After every edit, run `bun run lint && bun run type-check` before committing. (Never use npm — see Commands.) The pre-commit hook formats staged files with Prettier; CI fails on unformatted files (`bun run format:check`, fix with `bun run format`).
- Fix **all** lint errors, including unused imports. No partial fixes left behind.
- When investigating CI failures, read the **full** CI output — don't stop at the first error.
- **Implement batch changes incrementally.** After each file or logical group of changes, run lint and type-check before continuing. If anything fails, fix it before moving on.
- See `docs/3. architecture/dev-tooling.md` for hook bypass policy, watch-mode usage, and coverage baseline updates.

---

## Commands

All commands use `bun run`. Never use npm or pnpm.

```bash
# Docker dev (primary workflow — postgres:5432, backend:3001, frontend:3000)
bun run start / stop / restart / docker:logs

# Outside Docker
bun run dev            # all apps via Turbo watch mode

# Database
bun run db:migrate / db:seed / db:studio

# Quality — lint has zero warnings policy
bun run lint / type-check / format:check / test / build
```

---

## Architecture

```
apps/
  backend/    # Fastify + Prisma + JWT auth
  frontend/   # React 18 + Vite + Tailwind + TanStack Query + Zustand
packages/
  shared/     # Zod schemas and TypeScript types — imported by both apps
docs/
  0. reference/     # User references (AI cheatsheet, etc.)
  1. research/      # Competitor analysis
  2. design/        # Design anchors, philosophy, system, definitions
  3. architecture/  # Architecture, testing approach, auth lifecycle
  4. planning/      # Implementation plan + feature spec folders
  5. built/         # Completed features by category (income/committed/discretionary/surplus/overview/ui/infrastructure)
```

---

## Conventions

- **Package manager:** Bun — use `bun add`, `bun install`, `bun run`
- **Dependencies:** pinned to exact versions, no update bot; upgrades are deliberate PRs. See `docs/3. architecture/dependency-management.md`
- **TypeScript:** Strict mode with `noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess`. Prefix intentionally unused vars with `_`
- **Linting:** ESLint zero warnings — always run `bun run lint` before committing. Each app's `src/` uses its own `eslint.config.js`; everything else (shared, e2e, scripts, tooling configs) uses the root `eslint.config.js`. Coverage map: `docs/3. architecture/dev-tooling.md`.
- **Line endings:** LF everywhere, enforced by `.gitattributes`.
- **Shared schemas:** Zod schemas live in `packages/shared/src/schemas/` — never duplicate between apps
- **Database changes:** Always use `bun run db:migrate` (interactive Prisma migrations) — never edit schema without a migration
- **No hardcoded colours:** Always use Tailwind design tokens — never hex values or `rgba()` in component code
- **No dashed borders:** Never use `border-dashed` in component code. The design system uses solid borders exclusively. Only two exceptions exist: `SnapshotDot` (auto vs manual distinction) and `CashflowYearBar` (today marker). All add/ghost buttons must follow the `GhostAddButton` pattern with solid borders.
- **Design-system enforcement:** Two layers catch drift automatically. `apps/frontend/eslint.config.js` blocks hex/`rgba()`/`border-dashed` in `className` strings and `min-h-screen`/missing-`min-h-0` in pages. `apps/frontend/src/design-system.test.tsx` asserts structural invariants (`PageHeader` presence, `TwoPanelLayout` delegation, `GhostAddButton` in curated right-panel headers, left-panel scroll anatomy). Add new pages to `EXEMPT_PAGES` only when they're legitimately special-cased (full-screen, auth).

---

## Panel Layout

All pages use `TwoPanelLayout`. Panel headers follow strict patterns defined in `docs/2. design/design-system.md` § 3.1.

- **Left panel headers** must use the `PageHeader` component — never inline markup
- **Left panel scroll structure:** Every left panel must use `flex flex-col h-full` with `PageHeader` as the first child and a `<div className="flex-1 overflow-y-auto">` wrapping all scrollable content below it. Page wrappers must use `h-full` (never `min-h-screen`) to maintain the height constraint chain.
- **Left panel content** (nav lists, summaries, selectors) uses `px-4` horizontal padding to align with `PageHeader`
- **Left panel nav buttons:** use `LeftNavButton` (`components/common/LeftNavButton.tsx`) — `px-4 py-2.5`, accent indicator pattern (`bg-{accent}/14 border-l-2 border-{accent} rounded-r-sm`)
- **Left panel footer:** `border-t border-foreground/10 px-4 py-3`
- **Right panel headers:** use `RightPanelHeader` (`px-4 py-3 border-b border-foreground/5`, title in `<h2>` with `font-heading text-base font-bold text-foreground`); breadcrumb trails use `Breadcrumb`
- **Panel states:** loading, error and empty states come from `PanelState`; confirmations go through `ConfirmDialog`, form modals through `Modal`
- **Right panel add buttons:** use `GhostAddButton` pattern (`components/tier/GhostAddButton.tsx`) — never custom button styles

---

## UI/Design Standards

See `docs/2. design/design-system.md` for full details. Key invariants:

- No dashed borders (covered in Conventions above) — use solid borders or background-colour differentiation.
- All right panels must include `min-h-0` for proper scroll containment (paired with `flex-1 overflow-y-auto`).
- Use the shared subheading utility classes — never ad-hoc text styling.
- Tooltip / glossary placement follows the rules in `design-system.md`.
- Design-pattern documentation lives in `design-system.md`, **not** in this file.

---

## Project Structure / Domain Rules

Structural layout is in **Architecture** above. Domain rules:

- **Contributions** flow from the Discretionary waterfall — never directly from account forms. One exception: an ISA account form records the amount already paid in this tax year (`isaYearContribution`), a starting point for the allowance bar, not a recurring contribution.
- **Household members always exist** (at minimum, the current user). Never branch on "empty household".
- **`formatCurrency` requires the `showPence` setting** — verify the prop is threaded through to every sub-component that calls it.
- **Money is rounded with `toGBP`** from `@finplan/shared`, once at a calculation's output (as cashflow and snapshots do) — don't add ad-hoc `Math.round`/`toFixed` rounding.
- **Day-based backend calculations use UTC calendar days** (cashflow `utcDay`, snapshot `utcDateKey`).

---

## Security Conventions

- **Auth middleware required:** Every new route must use `authMiddleware` (active-household scoped) or `userOnlyAuth` (user scoped, e.g. logout, sessions, switching household) in `preHandler` unless explicitly public. Public routes are listed in `docs/3. architecture/system/authorisation-model.md`.
- **One authorisation module:** Household membership and role checks go through `services/authorisation.ts` (`assertActiveHousehold`, `requireMembership`, `requireOwner`, `requireOwnerOrAdmin`, `assertOwnerOrAdmin`) — never query `member` and compare roles inline
- **householdId from middleware only:** Never accept householdId from URL params for data scoping — always use `req.householdId!`
- **Throw, don't inline errors:** Use error class hierarchy (`NotFoundError`, `AuthenticationError`, etc.), never `reply.status().send()` for errors
- **Audit all actions:** Wrap mutations in `audited()` with `actorCtx(req)`. Inside a transaction a service already manages, use `auditEventTx(tx, …)`. For mutationless events (login attempts, logout, refresh) use `auditEvent()` from `audit.service.ts`. Never call `auditLog.create` directly (on `prisma` or a transaction client) — enforced by ESLint.
- **No `any` in security paths:** Auth middleware, token handling, and API client must be fully typed
- **Generic auth messages:** Login/register errors must never reveal whether an account exists
- **Error masking:** Use `NotFoundError` for both "not found" and "not owned" — never reveal resource existence to unauthorised callers
- **No real personal data in the repo:** The repo is public. Never commit a real name, personal email, or production domain — this includes test fixtures and HTML mockups, not just docs/issues. Use placeholders (`Jane Smith` / `jane@example.com` / `test@test.com` / `example.com`). Enforced by `bun run privacy:check` (CI + pre-commit); real values to catch go in the private denylist (`PRIVACY_DENYLIST` secret or gitignored `scripts/privacy-denylist.local.txt`), never the repo. Full policy: `docs/3. architecture/issue-workflow.md` → Privacy rules.

---

## Testing

Both apps run Bun's native `bun test --parallel`, which gives every file a fresh global so `mock.module()` cannot leak between files. Use the package scripts:

```bash
cd apps/backend && bun run test            # or: bun scripts/run-tests.ts [filter] [bun test flags]
cd apps/backend && bun scripts/run-tests.ts auth   # files whose path contains "auth"
cd apps/backend && bun run test:coverage   # lcov to coverage/lcov.info
cd apps/frontend && bun run test           # bun test --parallel; also test:coverage, test:watch
```

The backend goes through `scripts/run-tests.ts`, not bare `bun test`: it migrates the test database and clones it once per worker, since the DB-backed tests empty every table. Frontend uses MSW for HTTP mocking.

---

## Docs & Specs

Before implementing any feature, read the relevant specs in `docs/`:

- `docs/2. design/design-anchors.md` — non-negotiable product invariants (read first)
- `docs/2. design/design-system.md` — design tokens, components, typography, colour, motion
- `docs/2. design/definitions.md` — canonical tooltip text for financial terms
- `docs/3. architecture/` — architecture, testing approach, auth lifecycle
- `docs/4. planning/[feature]/` — feature spec folders (spec + plan per feature)

---

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`) runs on PRs to `stage` and on pushes to `stage`/`main`: lint + format check + type-check + knip, tests (one job per package, backend with a real postgres service, plus the root `scripts/*.test.ts`) and the merged coverage gate, privacy scan, compile check, a Docker build of the production images (no push), bundle size and Lighthouse; E2E runs on PRs only.

- **One setup, one build:** every job sets up through `.github/actions/setup` (Bun from `packageManager` in the root `package.json`, cached frozen-lockfile install, Prisma client). Check Compile is the only build; bundle size and Lighthouse download its `frontend-dist` artefact. Lint and build keep a Turbo cache. Never pin a literal `bun-version` — `scripts/bun-version.test.ts` fails on drift, including the Dockerfiles' `oven/bun` tags.

- **Security audit** (`.github/workflows/security-audit.yml`) runs daily, on PRs and `stage` pushes that change a `package.json`, `bun.lock` or the audit gate, and from `ci.yml` on push to `main`. It deliberately does not run on every PR, so a new upstream advisory doesn't turn unrelated PRs red.
- **Tests run as parallel jobs:** `test-backend` (with the postgres service), `test-frontend` and `test-shared` each upload their lcov; the `Test` job merges them and runs the coverage gate (`scripts/check-coverage.ts`).
- **Deploy is disabled** (`if: false`) until the self-hosted runner in `docs/4. planning/_future/ci-self-hosted-runner/plan.md` exists. When re-enabled it runs on push to `main` and `needs` all eleven check jobs: lint-and-typecheck, test-backend, test-frontend, test-shared, test, check-compile, docker-build, security-audit, privacy-scan, frontend-perf-size, frontend-perf-lhci.
- **Release** (`.github/workflows/release.yml`) runs via `workflow_run` only after CI succeeds on a push to `main`.
- **Actions are pinned by commit SHA** with a `# vX.Y.Z` comment; raise them by hand (`docs/3. architecture/dependency-management.md`).

CodeQL (`.github/workflows/codeql.yml`) scans pushes to `main`/`stage` and PRs into them.

Frontend perf budgets (bundle size + Lighthouse): see `docs/3. architecture/frontend-perf.md`. Local: `cd apps/frontend && bun run size` (bundle) or `bun run lhci` (Lighthouse, needs full stack running).

---

## Design Context

Read `docs/2. design/design-anchors.md` first for non-negotiable invariants. Full design system in `docs/2. design/design-system.md`. Design philosophy and aesthetic direction in `docs/2. design/design-philosophy.md`. The product name is always "finplan" (lowercase).
