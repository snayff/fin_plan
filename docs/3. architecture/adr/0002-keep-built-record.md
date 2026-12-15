# 0002. Keep `docs/5. built/` despite the no-history principle

- **Status:** accepted
- **Date:** 2026-12-13
- **Supersedes:** none

## Context

Principle 2 of PROC-007 keeps a record only if it explains why something current is as it is and neither the code nor git can show that, so completed-feature narratives would not be kept. finplan's `/verify-implementation` moves each completed feature's design, spec and plan from `docs/4. planning/` to `docs/5. built/<category>/`, and later features and the `write-design` and `write-spec` skills read them to learn what a feature was meant to do.

## Decision

`docs/5. built/` stays. It is the one exception to PROC-007 principle 2. Reviews, drafts and spike reports are still not kept.

## Consequences

`docs/5. built/` holds intent, not current state; where it and the code disagree the code is right, and where it and the rulebook disagree the rulebook is. A future ADR may retire the folder once the specs it holds are carried by design docs and tests.
