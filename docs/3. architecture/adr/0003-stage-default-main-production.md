# 0003. `stage` is the default branch and `main` is production

- **Status:** accepted
- **Date:** 2026-12-13
- **Supersedes:** none

## Context

The default branch was once called `main` and a separate branch held production. In April 2026 the old `main` was renamed `stage`. In December 2026 a new `main` became the production branch (PR #298). Coolify clones the production branch on every deploy, so that branch must never be deleted.

## Decision

Two long-lived branches. `stage` is the default branch and receives squash merges of feature branches. `main` is production, receives only merge-commit release PRs from `stage` and is protected by the "Protect Main" ruleset. `main` is never deleted and never the head of a PR.

## Consequences

Recorded as `PROC-001` and `PROC-002`. A branch deleted by auto-delete-head-branches cannot be `main`, which is why a release synced back to `stage` goes through a temporary branch (`system/deployment.md`).
