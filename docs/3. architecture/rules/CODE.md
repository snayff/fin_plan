# CODE — Code quality and conventions

See `docs/3. architecture/rulebook.md` for the entry format and enforcement values. How the tools are wired (hooks, coverage of each lint config, knip): `docs/3. architecture/dev-tooling.md`.

### CODE-001 — Lint and type-check after every logical group of changes

- **Rule:** After every edit, run `bun run lint && bun run type-check` before committing. In a batch of changes, run them after each file or logical group and fix any failure before moving on, rather than at the end. When investigating a CI failure, read the full CI output, not only the first error.
- **Why:** An error found after thirty files is a search; found after one it is a line. The first error in CI output often hides the real cause.
- **Applies to:** all
- **Enforcement:** automated at commit (pre-commit lint-staged) and push (pre-push type-check), and in CI; the incremental habit is reviewed.

### CODE-002 — Zero lint warnings; fix every error, including unused imports

- **Rule:** ESLint runs with `--max-warnings=0`. Fix all lint errors, including unused imports; no partial fixes are left behind. Each app's `src/` uses its own `eslint.config.js`; everything else (shared, e2e, scripts, tooling configs) uses the root `eslint.config.js`.
- **Why:** A warning nobody fixes teaches everyone to ignore warnings.
- **Applies to:** all
- **Enforcement:** automated (`bun run lint`; coverage map in `dev-tooling.md`).

### CODE-003 — TypeScript is strict, with unused values prefixed `_`

- **Rule:** Strict mode with `noUnusedLocals`, `noUnusedParameters` and `noUncheckedIndexedAccess`. An intentionally unused variable or parameter is prefixed with `_`.
- **Why:** The unchecked-index and unused-value flags catch real defects; the prefix says the omission is deliberate.
- **Applies to:** all
- **Enforcement:** automated (`bun run type-check`).

### CODE-004 — Bun is the package manager

- **Rule:** Use `bun add`, `bun install` and `bun run`. Never npm or pnpm.
- **Why:** One lockfile (`bun.lock`) and one runtime; CI installs a frozen lockfile.
- **Applies to:** all
- **Enforcement:** automated (CI installs with a frozen `bun.lock`).

### CODE-005 — Shared schemas live in `packages/shared`

- **Rule:** Zod schemas live in `packages/shared/src/schemas/` and are imported by both apps. They are never duplicated between apps.
- **Why:** A copy of a schema in each app drifts, and the contract the two sides share stops being one contract.
- **Applies to:** frontend, backend
- **Enforcement:** reviewed; dead copies surface in knip.

### CODE-006 — Database changes ship with a migration

- **Rule:** A change to the Prisma schema is made through `bun run db:migrate` (interactive Prisma migration). The schema is never edited without a migration.
- **Why:** The deployed database changes only through migrations, so a schema edit with none breaks the next deploy.
- **Applies to:** backend, data
- **Enforcement:** reviewed.

### CODE-007 — Line endings are LF everywhere

- **Rule:** Text files are stored and checked out with LF, enforced by `.gitattributes` (`* text=auto eol=lf`; `.bat` files CRLF).
- **Why:** Mixed endings produce whole-file diffs and failing format checks.
- **Applies to:** all
- **Enforcement:** automated (`.gitattributes`; `bun run format:check` in CI).

### CODE-008 — A hook bypass is allowed only because CI re-runs the checks

- **Rule:** `git commit --no-verify` and `git push --no-verify` are sanctioned escape hatches. The pre-commit checks (ESLint, Prettier, privacy scan) and the pre-push type-check are re-run in CI, so a bypass cannot reach `stage` or `main` unchecked. A check that CI does not re-run is not bypassed.
- **Why:** A hook that blocks work with no way out gets removed; the guarantee lives in CI.
- **Applies to:** all
- **Enforcement:** automated (CI jobs lint-and-typecheck, privacy-scan). Policy detail: `dev-tooling.md`.

### CODE-009 — Dependencies are pinned to exact versions

- **Rule:** Every `dependencies`, `devDependencies` and `overrides` entry in the `package.json` files is an exact version (never `^` or `~`); the only exception is the workspace package `@finplan/shared`. Versions move only in a deliberate upgrade PR of their own, with `package.json` and `bun.lock` committed together and the lockfile installed frozen in CI. Held-back pins are recorded in `dependency-management.md`.
- **Why:** Ranges let `bun install` move versions nobody chose, and a weekly stream of bot PRs cost more review than the upgrades were worth (December 2026).
- **Applies to:** all
- **Enforcement:** automated (`scripts/pinned-dependencies.test.ts` fails on any range; `bunfig.toml` saves exact versions).
