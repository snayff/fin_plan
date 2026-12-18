# Dev Tooling — Hooks, Watch Mode, Coverage

> Local-and-CI feedback loop for finplan.

## Lint, type-check and format: what covers what

| Command                | Covers                                                                                                                                                                                                                                          |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run lint`         | Each app's `src/` with its own `eslint.config.js` (through Turbo), then `bun run lint:root`.                                                                                                                                                    |
| `bun run lint:root`    | Everything else, with the root `eslint.config.js`: `packages/shared`, the Playwright suite (`apps/frontend/e2e`, `playwright.config.ts`), the root `scripts/`, each app's `scripts/`, the Prisma seed script and the build and tooling configs. |
| `bun run type-check`   | Each package's `tsconfig.test.json` (source and tests), the frontend's `tsconfig.e2e.json`, each app's `tsconfig.tooling.json` (its `scripts/`, Prisma files and build configs), then `scripts/tsconfig.json` for the root scripts.             |
| `bun run format:check` | Prettier over the whole repo (config in the root `package.json`). `bun run format` writes the fixes.                                                                                                                                            |

ESLint config ownership is by path: `apps/{backend,frontend}/src/**` belongs to the app's config, which keeps the audit, design-system and query-key rules; the root config ignores those folders and lints the rest. A new folder of code outside an app's `src/` is linted by the root config with no change. Zero warnings everywhere.

**Prettier.** `.prettierignore` skips the lockfile, Prisma's migration history and the vendored agent skills (`.agents/`, and `agent-browser`, `dogfood` and `shadcn` under `.claude/skills/`), on top of everything `.gitignore` already skips. CI runs `format:check` in the Lint & Type Check job.

**Line endings.** `.gitattributes` stores and checks out every text file with LF (`* text=auto eol=lf`), whatever `core.autocrlf` is set to; `.bat` files get CRLF and binary types are marked `binary`. On a checkout made before the file existed, refresh the working tree once (with no uncommitted changes): `git rm -r --cached -q . && git reset --hard`.

**Blame.** The repo-wide reformat is listed in `.git-blame-ignore-revs`. GitHub skips it in blame views automatically; locally, run once:

```bash
git config blame.ignoreRevsFile .git-blame-ignore-revs
```

**Rebasing a branch across the reformat.** Formatting conflicts don't need resolving by hand. Rebase onto `stage`, and for each conflicted file take your side, run Prettier on it and continue:

```bash
git rebase origin/stage
# on conflict, for each conflicted file:
git checkout --theirs -- <file> && bunx prettier --write <file> && git add <file>
git rebase --continue
```

During a rebase `--theirs` is the branch being replayed (your commit). This is only safe where the conflict is formatting alone; if `stage` also changed the logic in that file, merge it properly.

## Pre-commit hook

Runs `lint-staged` (config in `.lintstagedrc.js`). On the staged files it:

1. Runs `eslint --fix --max-warnings=0` on `*.{js,jsx,ts,tsx,cjs,mjs}`. Files under an app's `src/` are linted from inside that app, so its config and relative `files` globs apply; every other file is linted from the root with the root config.
2. Runs `prettier --write --ignore-unknown` on every staged file, after ESLint, so what is committed is Prettier's output.
3. Runs the repo-wide privacy scan (`bun scripts/check-privacy.ts`).

Typical run ≤ 5 s for 1–5 files.

**Bypass:** `git commit --no-verify` — sanctioned escape hatch. CI re-runs full lint, the format check and the privacy scan on PRs, so a bypass cannot reach `stage`/`prod` un-checked.

## Pre-push hook

Runs `bun run type-check` (every package through Turbo, then the root scripts). Typical run 10–25 s.

**Bypass:** `git push --no-verify` — same policy as pre-commit. CI re-runs type-check.

## Test watch mode

```bash
cd apps/frontend && bun run test:watch        # bun test --parallel --watch
cd apps/backend && bun run test:watch         # same, with the per-worker test databases
cd apps/backend && bun scripts/run-tests.ts auth --watch   # files matching "auth"
```

- Bun's own `--watch`: re-runs on save, still under `--parallel`, so every file keeps its fresh global (`mock.module()` never leaks).
- The backend's watch keeps its cloned worker databases until you stop it with Ctrl+C, then drops them.

## Dead code (knip)

`bun run knip` lists unused files, exports, exported types and dependencies across the workspaces. CI runs it in the Lint & Type Check job, and any finding fails the job. Config is in `knip.json` at the repo root:

- `ignoreExportsUsedInFile`: an export that its own file uses is not reported.
- `ignoreBinaries: docker-compose`: the root scripts call the system binary.
- `apps/backend/src/setup-test-user.ts` is an entry: it is run by hand (see `testing/user-journey-testing.md`).
- Deliberate aliases carry a `/** @alias */` JSDoc tag (for example `renameHouseholdSchema`), so they are not reported as duplicate exports.

When knip reports something, delete it rather than ignore it, unless a tool knip can't see uses it. In that case add an ignore entry with a reason here.

## Coverage floor & ratchet

CI gates **true whole-codebase coverage** for all three packages (`apps/backend`,
`apps/frontend`, `packages/shared`), climbing toward a **90/90** target.

- **How it's measured:** each package's `test:coverage` runs `bun test --parallel
--coverage`, which writes one lcov report, merged across every test file and
  worker, to `<package>/coverage/lcov.info` (set in each `bunfig.toml`). In CI each
  package's test job uploads it and the `Test` job downloads all three.
  `scripts/check-coverage.ts` merges every `<package>/coverage/**/lcov.info`
  (`scripts/coverage-lcov.ts`) into real line/function coverage over the whole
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

## Vendored skills

`.claude/skills/skills-lock.json` lists the skills that come from upstream repositories, each pinned by a content hash. They are re-synced on demand, when one misbehaves or a needed fix lands upstream, never on a schedule:

1. Re-add the skill from the source named in `skills-lock.json` with the skills CLI that maintains that file, which rewrites the skill folder and its `computedHash`.
2. Commit the folder and `skills-lock.json` together, in a PR of their own.

A vendored skill is never edited in place; a local change would be lost at the next re-sync and makes the hash a lie. Owned skills (everything not in the lock file) follow PROC-012, checked by `scripts/skill-files.test.ts`.
