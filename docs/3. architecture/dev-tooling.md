# Dev Tooling — Hooks, Watch Mode, Coverage

> Local-and-CI feedback loop for finplan.

## Pre-commit hook

Runs `lint-staged` (config in `.lintstagedrc.js`). It does two things:

1. Runs `eslint --fix --max-warnings=0` on staged `*.{js,jsx,ts,tsx,cjs,mjs}` files. It groups files by workspace and runs ESLint from inside each workspace that has an `eslint.config.js`, so the workspace's own rules apply. Typical run ≤ 5 s for 1–5 files.
2. Runs the repo-wide privacy scan (`bun scripts/check-privacy.ts`) on every commit.

**Bypass:** `git commit --no-verify` — sanctioned escape hatch. CI re-runs full lint and the privacy scan on PRs, so a bypass cannot reach `stage`/`prod` un-checked.

## Pre-push hook

Runs `bun run type-check` (full workspace, via Turbo). Typical run 10–25 s.

**Bypass:** `git push --no-verify` — same policy as pre-commit. CI re-runs type-check.

## Test watch mode

```bash
cd apps/backend                               # or apps/frontend
bun scripts/run-tests.ts --watch              # all files
bun scripts/run-tests.ts auth --watch         # files matching "auth"
```

- Re-runs affected test file(s) on save, in a fresh `bun test` subprocess (preserves the per-file isolation guarantee). Both apps share the runner and its watch mode (`scripts/isolated-test-runner.ts`, `scripts/test-watch.ts`).
- Source → test mapping uses a filename heuristic: `foo.service.ts` → `foo.service.test.ts`, `Foo.tsx` → `Foo.test.tsx`. When no sibling exists and a filter is active, falls back to all test files matching the filter.

## Dead code (knip)

`bun run knip` lists unused files, exports, exported types and dependencies across the workspaces. CI runs it in the Lint & Type Check job, and any finding fails the job. Config is in `knip.json` at the repo root:

- `ignoreExportsUsedInFile`: an export that its own file uses is not reported.
- `ignoreBinaries: docker-compose`: the root scripts call the system binary.
- Root `ignoreDependencies: lint-staged, prettier`: the husky pre-commit hook runs them, and knip doesn't see that.
- `apps/backend/src/setup-test-user.ts` is an entry: it is run by hand (see `testing/user-journey-testing.md`).
- Deliberate aliases carry a `/** @alias */` JSDoc tag (for example `renameHouseholdSchema`), so they are not reported as duplicate exports.

When knip reports something, delete it rather than ignore it, unless a tool knip can't see uses it. In that case add an ignore entry with a reason here.

## Coverage floor & ratchet

CI gates **true whole-codebase coverage** for all three packages (`apps/backend`,
`apps/frontend`, `packages/shared`), climbing toward a **90/90** target.

- **How it's measured:** each package's isolated runner emits one lcov report per
  test file under `<package>/coverage/`. `scripts/check-coverage.ts` merges them
  all (`scripts/coverage-lcov.ts`) into real line/function coverage over the whole
  codebase.
- **Every source file counts.** Bun's lcov lists only the files some test loaded,
  so the gate adds every other source file in the package (`PACKAGES` in
  `scripts/check-coverage.ts`) at 0%. Their line and function counts are
  estimated from the type-stripped source; the estimate errs towards lower
  coverage. Test files and test helpers (`src/test/`, `__tests__/`) are left out
  of the totals. `bun run coverage:gaps` lists never-loaded files too. This replaced an earlier per-file **mean** of coverage percentages,
  which both misreported coverage and could never trend to 90% — every new test
  file dragged the average down. **Do not reintroduce a per-file mean.**
- **Baseline:** `coverage-baseline.json` at the repo root — per-package
  functions/lines percentages, capped at the 90 target once reached.
- **Floor:** fixed safety net in `scripts/check-coverage.ts` (functions ≥ 50%,
  lines ≥ 70%). The real upward pressure is the per-package ratchet.
- **Ratchet:** any drop > 1 pp on any metric for any package fails CI.

**Workflow — raising coverage:**

```bash
# 1. See the biggest gaps (most uncovered lines first)
bun run coverage:gaps                 # all packages, or: bun run coverage:gaps apps/backend

# 2. Add meaningful happy/unhappy tests for a chosen file, then re-measure
bun run coverage:backend              # or coverage:frontend / coverage:shared
#   backend needs a live Postgres — see the test runner notes / docker-compose.dev.yml
bun run coverage:check                # merges lcov, prints distance-to-90, gates

# 3. Lock in the gain so it can't regress
bun run coverage:bump                 # raises coverage-baseline.json to current (≤ 90)
```

**Workflow — resetting the baseline** (only when the measurement itself changes,
for example when the gate starts counting files it used to miss, never to hide a
real drop):

CI runs on Linux, and Bun counts lines differently on Windows: the backend measures up to
15 pp higher there than in CI. So a reset uses CI's numbers, not a local run.

```bash
# Push the measurement change, let CI's Test job run, then:
gh run download <run-id> -n coverage-report -D ci-cov
bun scripts/bump-baseline.ts --reset --from ci-cov/coverage-current.json
```

`bun scripts/bump-baseline.ts --reset` without `--from` resets from local lcov,
which is fine on Linux but not on Windows. The same applies to a big
`coverage:bump` made on Windows: if CI then fails the ratchet, bump from CI's
artefact with `--from` instead.

Commit the lowered `coverage-baseline.json` in the same PR as the measurement
change and say why in the PR description, so reviewers see it.

`coverage:check` writes `coverage-current.json` (git-ignored) for inspection and
the CI artefact. When a metric reaches 90, the baseline pins at 90 rather than
letting the required margin creep above the target.
