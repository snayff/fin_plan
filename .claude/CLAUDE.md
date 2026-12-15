# finplan — Claude Code Context

Household financial planning SaaS built around a **Waterfall** model: income → committed spend → discretionary spend → surplus. Multi-member households, forecasting and cashflow, gifts, and asset/account tracking. Full-stack TypeScript monorepo: Fastify + Prisma backend, React/Vite frontend, shared Zod schemas, run with Bun. Work branches off `stage`.

This file only points. It holds no rules, no design and no code layout: rules are in the rulebook, design in `docs/2. design/`, structure in the architecture docs. Do not add any of those here (`docs/3. architecture/where-things-go.md`).

---

## Read first

- `docs/3. architecture/rulebook.md` — index of every rule (`PROC`, `CODE`, `UI`, `DOM`, `SEC`, `TEST`, `CI`) with a "when touching X, read Y" table. Read the category files that apply to what you are touching **before** designing or changing anything.
- `docs/2. design/design-anchors.md` — non-negotiable product invariants. Read first for any feature (PROC-008). Then `design-system.md` (tokens, components, panel anatomy), `definitions.md` (canonical tooltip text), `design-philosophy.md`.
- `docs/3. architecture/system/architecture.md` — current-state architecture and code layout.
- `docs/3. architecture/where-things-go.md` — the placement test for where a new fact belongs.
- `docs/3. architecture/issue-workflow.md` — tickets, tracks, labels, privacy. `docs/3. architecture/landing.md` — how a branch lands and releases.
- `docs/3. architecture/testing/_testing_readme.md` and `dev-tooling.md` — test layers and run commands; hooks, coverage, lint coverage map.
- `docs/3. architecture/adr/` — why decisions were made. History only; do not read it to learn current rules.
- `docs/4. planning/[feature]/` — feature spec and plan. `docs/5. built/` — completed features.

---

## Never skip

- Work in a feature branch in its own worktree, off `stage`; check `git branch --show-current` first. Never commit to `main`. PRs target `stage` (PROC-001, PROC-002).
- Run `bun run lint && bun run type-check` after every logical group of changes, before committing. Zero warnings. Bun only, never npm or pnpm (CODE-001, CODE-002, CODE-004).
- The repo is public: no real names, emails, domains or infra detail in code, docs, fixtures or issues (SEC-009, PROC-004). Security weaknesses go to private Security Advisories.
- Create tickets with `/create-new-ticket` and advance them with `/progress-ticket <N>`, never ad hoc (PROC-003).
- A change that conflicts with a rule needs the user's explicit approval first; changing a rule means rewriting it in place with an ADR (PROC-005, PROC-006).
- Backend tests go through `scripts/run-tests.ts`, never bare `bun test` (TEST-008). Dependencies are pinned to exact versions (CODE-009).
- Every new route is authenticated, scoped by `req.householdId!`, and its mutations audited (SEC-001, SEC-003, SEC-005).

---

## Commands

All commands use `bun run`.

```bash
# Docker dev (primary workflow — postgres:5432, backend:3001, frontend:3000)
bun run start / stop / restart / docker:logs

# Outside Docker
bun run dev            # all apps via Turbo watch mode

# Database
bun run db:migrate / db:seed / db:studio

# Quality — lint has zero warnings policy
bun run lint / type-check / format:check / test / build

# Tests (backend goes through scripts/run-tests.ts)
cd apps/backend && bun run test            # or: bun scripts/run-tests.ts [filter]
cd apps/backend && bun run test:coverage
cd apps/frontend && bun run test
```

The pre-commit hook formats staged files with Prettier and runs the privacy scan; CI fails on unformatted files (`bun run format:check`, fix with `bun run format`). Hook bypass policy, watch mode and coverage baseline updates: `docs/3. architecture/dev-tooling.md`.

The product name is always "finplan" (lowercase).
