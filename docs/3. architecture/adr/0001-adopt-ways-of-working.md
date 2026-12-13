# 0001. Adopt parts of the ways-of-working kit

- **Status:** accepted
- **Date:** 2026-12-13
- **Supersedes:** none

## Context

finplan's rules lived as prose bullets in `.claude/CLAUDE.md`: no IDs, no statement of how each was enforced, no record of why. Two enforcement layers already exist (ESLint and `design-system.test.tsx`) but nothing mapped a rule to its check. The author keeps a standard ways-of-working kit (a rulebook, ADRs, a placement test, a reviewer agent, a defect scale) that is not authoritative; finplan was compared against it and the parts that fit were chosen.

## Decision

Adopt, under `docs/3. architecture/`:

- a rulebook with stable IDs and enforcement values, split by category (`PROC`, `CODE`, `UI`, `DOM`, `SEC`, `TEST`, `CI`), with `.claude/CLAUDE.md` reduced to pointers and the few commands needed first;
- ADRs, including this one;
- the placement test (`where-things-go.md`);
- the kit's `TEST` rules, extended with finplan's runner, MSW and coverage rules;
- the P1 to P5 defect scale, and the read-only `adversarial-reviewer` agent, called by `/verify-implementation`;
- the landing checks that survive finplan's PR-and-squash flow (`landing.md`), and `scripts/checkpoint.sh`.

Not adopted: the kit's work-item model (`type:` and `status:` labels, `work/` drafts, ready test with a cold-read subagent), its batch orchestrator, and fast-forward landing. finplan's three tracks, the checklist in the issue body and the `/progress-ticket` pipeline stay as they are.

## Consequences

Rules are cited by ID from tickets, reviews and tests. Produced or changed: `PROC-001` to `PROC-011`, `CODE-001` to `CODE-009`, `UI-001` to `UI-007`, `DOM-001` to `DOM-005`, `SEC-001` to `SEC-009`, `TEST-001` to `TEST-010`, `CI-001` to `CI-004`. Skills and code comments that cited CLAUDE.md sections now cite rule IDs. The kit stays a source, not an authority: finplan changes its own rules by PROC-006.
