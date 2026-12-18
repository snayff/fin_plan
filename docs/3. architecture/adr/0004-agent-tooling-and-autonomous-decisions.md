# 0004. Agent tooling rules and autonomous decisions

- **Status:** accepted
- **Date:** 2026-12-18
- **Supersedes:** none

## Context

finplan is built almost entirely through Claude Code, with project skills for each pipeline stage. A review of seven public agent-skill packs (obra/superpowers, pbakaus/impeccable, Leonxlnx/taste-skill, emilkowalski/skills, DietrichGebert/ponytail, juliusbrussee/caveman, MinishLab/semble) was compared with our rules. ADR 0001 adopted parts of an earlier kit on the same basis: the packs are sources, not authorities. Several problems surfaced. The skills had drifted from the rules, and nothing placed skills in the layers of `where-things-go.md`. Reviews had no shared finding format. Claude stopped to ask about choices the rules already settled. The user asked for more autonomy, provided the outcome stays correct.

## Decision

1. **Agent tooling is a layer** in `where-things-go.md`. Skills and agents hold procedures and cite rules. One named exception: a template a dispatched agent needs whole. Vendored skills (in `skills-lock.json`) are never edited, only re-synced on demand (`dev-tooling.md`). _Rejected:_ a new `AGENT` rule category. With only three rules it would add a category, tags and a table row for little gain, and `PROC` already covers reviews.
2. **PROC-012:** owned skills stay under a size limit held in the check, and descriptions say when to use the skill. _Rejected:_ setting `disable-model-invocation` on process skills, because `/progress-ticket` and `/execute-plan` invoke the stage skills through the Skill tool and the flag would stop every hand-off. Also rejected: putting the limit in the rule, because it is a tuned value (placement test Q2).
3. **PROC-013:** no steering of reviewers, no nested reviewer dispatch, and absence claims are confirmed. The integrity parts are a rule. Model choice and file-based briefs stay as skill procedure, because getting them wrong costs money, not correctness.
4. **PROC-010 is extended.** Findings carry a concrete case and evidence, reviews state what they did not check, and rejected findings carry forward with their reason. _Rejected:_ a separate rule for the finding format. The format is a template, kept in one agent file.
5. **PROC-014: decide from the sources, record rulings, stop on a fixed list.** The order is rule, anchor, design doc, spec, plan, ticket goal, codebase pattern, then a reversible choice that changes nothing the user would see. _Rejected:_ asking about every ambiguity, the earlier practice; it spends the user's time on choices the sources already settle. Also rejected: deciding everything and reporting only at the end, as one of the packs does; that would let a rule or design-anchor conflict, or a choice with outside effects, pass without the user. Rulings are checked by the adversarial reviewer, which re-derives each one and looks for unrecorded decisions. `stage` PRs merge on green, so on the enhancement and bug track the reviewer's ruling check is triggered by the kind of change, not only by what Claude chose to record.
6. **UI-009: money amounts are never truncated.** It belongs in `UI` rather than `DOM` because it is a display constraint. It is reviewed, because no reliable static check exists.
7. **PROC-007 principle 5 gains a check.** Repo paths cited in the rules, `rulebook.md`, `where-things-go.md` and owned skills must exist (`scripts/doc-paths.test.ts`). ADRs are out of scope because they quote paths as they were.

## Consequences

The pipeline skills can be checked against the rules they cite. Claude asks fewer questions, and each decision it takes is visible and reviewable. The cost is that a reviewer pass runs on more enhancement and bug PRs.

Rules produced: PROC-012, PROC-013, PROC-014, UI-009. Rules changed: PROC-007 (enforcement), PROC-010 (finding evidence, unchecked scope, rejected findings).
