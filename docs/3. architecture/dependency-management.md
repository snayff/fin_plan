# Dependency Management

No bot raises dependency versions. Every version is **pinned exactly** and
moves only when someone decides to upgrade it, in a change of its own that CI
proves. The one automated path is security: Dependabot opens a PR when an
advisory affects a pinned version.

This replaced Renovate (December 2026). A weekly stream of grouped bot PRs
cost more review than the upgrades were worth, and ranges let `bun install`
move versions nobody had chosen.

## Pinning

- **npm packages:** every `dependencies`, `devDependencies` and `overrides`
  entry in the four `package.json` files is an exact version (`1.2.3`, never
  `^1.2.3` or `~1.2.3`). The only exception is `@finplan/shared`, a workspace
  package that resolves to the local copy.
  `scripts/pinned-dependencies.test.ts` fails on any range.
- **`bun add` saves exact versions:** `exact = true` under `[install]` in the
  root, backend and frontend `bunfig.toml`.
- **Lockfile:** `bun.lock` is committed and CI installs with
  `--frozen-lockfile`, so transitive versions only move when the lockfile does.
- **Bun:** one version, `packageManager` in the root `package.json`. CI reads
  it; the Dockerfiles' `oven/bun` tags must match
  (`scripts/bun-version.test.ts`).
- **GitHub Actions:** pinned by commit SHA with a `# vX.Y.Z` comment. Raise
  both together.

## Upgrading

An upgrade is ordinary work: a branch off `stage`, a PR, CI green.

1. Pick what to raise and read its changelog or release notes, not just the
   version number. A major version gets its own PR.
2. Prefer versions published at least 48 hours ago, so the ecosystem has had
   time to flag a regression or a compromised release.
3. Set the exact version in `package.json` (or `bun add <pkg>@<version>`),
   run `bun install`, and commit `package.json` and `bun.lock` together.
4. For Bun, change `packageManager` and every `oven/bun` tag in one commit.
5. Run `bun run lint && bun run type-check`, the tests and
   `bun run format:check` (a Prettier upgrade can reformat files).
6. When a pin is held back on purpose, record it under **Held versions**
   below with the reason, so the next upgrade knows why.

There is no fixed cadence. Upgrade when a fix or feature is needed, when an
advisory lands, or as a periodic sweep before a release.

## Held versions

Versions deliberately kept below the latest release, and why. Remove a row
when the hold is lifted.

| Package | Held at | Reason |
| ------- | ------- | ------ |
| _none_  |         |        |

## Security

- **Dependabot alerts** are on for the repository.
- **Dependabot security updates** are on: when an advisory affects a pinned
  version, Dependabot opens a PR against `stage` with the patched version.
  Review it like any upgrade; it must keep exact versions (the pinning test
  fails otherwise).
- **CVE triage: 48 hours.** A security PR is merged, or explicitly deferred
  with a reason in the audit allow-list, within 48 hours of opening.
- Routine version updates from Dependabot are **not** enabled: the repository
  has no `.github/dependabot.yml`, and must not gain one.

## CI Audit Gate

The Security Audit workflow (`.github/workflows/security-audit.yml`) runs
`bun scripts/check-audit.ts`, which wraps `bun audit --json` with severity
gating. It runs daily, on PRs and `stage` pushes that change a `package.json`,
`bun.lock` or the gate itself, and from `ci.yml` on push to `main`. It
does not run on every PR: a newly published advisory would otherwise turn
unrelated PRs red. The daily run surfaces those instead.

- **High/critical advisories fail the build** unless explicitly accepted.
- **Moderate/low advisories are reported** in the job log but never fail CI.

Accepted advisories live in `scripts/audit-allowlist.json`. To accept one:

1. Assess the advisory: is the vulnerable code path reachable? Is it dev-only
   tooling? Is a compatible fixed version available (prefer upgrading)?
2. Add an entry to the `advisories` array with the **GHSA id**, a **concrete
   reason**, and the **date**:
   ```json
   { "id": "GHSA-xxxx-xxxx-xxxx", "reason": "why it is accepted", "added": "YYYY-MM-DD" }
   ```
3. Remove the entry once the dependency is upgraded — the gate logs stale
   entries (`stale allow-list entry no longer matched`) so they are easy to
   spot and prune.

The allow-list is reviewed whenever dependencies are upgraded: every entry is
a deferred upgrade, not a permanent exception.
