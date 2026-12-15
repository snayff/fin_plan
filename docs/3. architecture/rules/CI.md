# CI — Continuous integration and release

See `docs/3. architecture/rulebook.md` for the entry format and enforcement values. The jobs and what each runs are in `.github/workflows/ci.yml`; deployment is `docs/3. architecture/system/deployment.md`; performance budgets are `docs/3. architecture/frontend-perf.md`.

### CI-001 — One setup, one build, no pinned Bun version

- **Rule:** Every job sets up through `.github/actions/setup` (Bun from `packageManager` in the root `package.json`, cached frozen-lockfile install, Prisma client). Check Compile is the only build; bundle size and Lighthouse download its `frontend-dist` artefact. Never pin a literal `bun-version`.
- **Why:** A version pinned in several places drifts, and a build repeated per job costs minutes for no new information.
- **Applies to:** infra
- **Enforcement:** automated (`scripts/bun-version.test.ts` fails on drift, including the Dockerfiles' `oven/bun` tags).

### CI-002 — Actions are pinned by commit SHA

- **Rule:** Every GitHub Action is pinned by commit SHA with a `# vX.Y.Z` comment. Raise the SHA and the comment together, by hand (`dependency-management.md`).
- **Why:** A tag can be moved; a SHA cannot, so a compromised action cannot change what CI runs.
- **Applies to:** infra
- **Enforcement:** reviewed.

### CI-003 — The security audit runs on a schedule and on dependency changes, not every PR

- **Rule:** `.github/workflows/security-audit.yml` runs daily, on PRs and `stage` pushes that change a `package.json`, `bun.lock` or the audit gate, and from `ci.yml` on push to `main`. It does not run on every PR.
- **Why:** A new upstream advisory should not turn unrelated PRs red, yet must still be seen within a day.
- **Applies to:** infra
- **Enforcement:** automated.

### CI-004 — Deploy depends on every check job

- **Rule:** Deploy is disabled (`if: false`) until the self-hosted runner in `docs/4. planning/_future/ci-self-hosted-runner/plan.md` exists. When re-enabled it runs on push to `main` and `needs` all eleven check jobs: lint-and-typecheck, test-backend, test-frontend, test-shared, test, check-compile, docker-build, security-audit, privacy-scan, frontend-perf-size, frontend-perf-lhci. Release (`.github/workflows/release.yml`) runs through `workflow_run` only after CI succeeds on a push to `main`.
- **Why:** Production receives only commits that passed every check.
- **Applies to:** infra
- **Enforcement:** reviewed.
