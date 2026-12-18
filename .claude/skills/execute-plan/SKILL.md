---
name: execute-plan
description: Use when a finplan feature has an approved plan in `docs/4. planning/<feature-name>/` and is ready to build. Invoke with `/execute-plan <feature-name>`.
---

# Execute Plan (fin_plan)

Standalone skill for executing fin_plan implementation plans with subagents, quality gates, and atomic commits.

**Announce:** "Executing plan for `<feature-name>`. I'll run in batches with review checkpoints, then handle code review, tests, cleanup, and commit."

## Pre-check: Plan Mode Bypass

If plan mode is active when this skill is invoked:

1. Write a single line to the session plan file: "No planning needed — proceeding to execute-plan Step 0."
2. Call ExitPlanMode immediately — do not run Explore agents, do not ask questions.
3. Upon user approval, begin at Step 0 without any further planning workflow.

## Step 0: Pre-flight Check

Before loading the plan, determine the feature's current state using targeted searches — do not launch broad Explore agents yet. Search the code cheaply: find where a symbol is defined before its references, get file locations before reading, read excerpts rather than whole files, and skip tests unless they are the subject. `bun scripts/exports-map.ts` lists each package's exports. Explore subagents get the same habits from the SubagentStart hook (`scripts/subagent-digest.ts`).

**Check A — Already implemented?**

Run these two checks:

1. Does `docs/5. built/*/<feature-name>/` contain a spec or plan file? (search across all category subdirs: income, committed, discretionary, surplus, overview, ui, infrastructure)
2. Grep `apps/` and `packages/` for 2–3 key identifiers from the feature name (e.g., component names, route paths, service names).

**If the feature appears already implemented** (either check finds evidence):

- Do NOT launch broad Explore agents.
- Read the spec's acceptance criteria (from `docs/5. built/<category>/<feature-name>/<feature-name>-spec.md` if it exists, otherwise `docs/4. planning/`).
- Run targeted greps for each acceptance criterion — check whether it is present in the codebase.
- Report to the user: "This feature appears already implemented. Here are the gaps I found: [list gaps, or 'none found']."
- Ask whether to fill gaps, skip, or run `/verify-implementation <feature-name>`.
- Do not continue to Step 1 unless the user explicitly asks to proceed with execution.

**Check B — Plan file missing and not yet implemented?**

If `docs/4. planning/<feature-name>/<feature-name>-plan.md` does not exist and the feature is NOT already implemented, stop and ask the user to run `/write-plan <feature-name>` first.

**If plan file exists and feature is not yet implemented:** proceed to Step 0.5.

## Step 0.5: Worktree

Every build runs in its own worktree on a feature branch off `stage` (PROC-001), whatever the plan's Infrastructure Impact says. If this session is already in a worktree on `feature/<feature-name>`, use it. Otherwise:

```bash
git fetch origin
git worktree add .claude/worktrees/<feature-name> -b feature/<feature-name> origin/stage
cd .claude/worktrees/<feature-name>
bun install --frozen-lockfile
```

- Announce: "Working in worktree `.claude/worktrees/<feature-name>` on branch `feature/<feature-name>`."
- All subsequent steps (code, tests, commits, doc moves) run in this worktree.
- The plan's Infrastructure Impact (`packages/shared/`, migrations) still matters for the commit step and the gate, not for where the work happens.

## Step 1: Load Plan

Read `docs/4. planning/<feature-name>/<feature-name>-plan.md`.

If it doesn't exist, ask the user to run `/write-plan <feature-name>` first.

The plan was reviewed and approved during `/write-plan`, so go straight to Step 1.5 without re-planning or re-exploring the codebase. Raise a question only when the plan contradicts itself or can't work as written.

## Step 1.5: Ledger and Execution Mode

**Ledger.** Create `.execute-plan/<feature-name>/ledger.md` in the worktree (gitignored). It is working state, not history (PROC-007), and survives compaction: after a compaction, read it before doing anything else. It holds one line per task (`pending`, `in progress`, `done`, `blocked`), every ruling, and every deferred P4/P5 finding. Task briefs and review packages for subagents are written beside it.

**Open choices (PROC-014).** When the plan leaves a choice open, settle it from the sources in PROC-014's order and append a ruling to the ledger: `what — rung — source (rule ID or path) — cost if wrong`. Stop and ask only on PROC-014's stop list, in one batch of up to five questions; carry on with any task the question does not block.

**Mode.** Choose without asking: fewer than 5 tasks → **A** (standard batch); 5 or more → **B** (implementer plus one reviewer per task). Record the choice as a ruling; the user can override it.

## Dispatching subagents

Every dispatch in this skill:

- names its model: `sonnet` for implementers and reviewers, the session's model only for a task the plan marks as hard;
- gets its brief as a file path (the plan header plus the one task, cut from the plan into `.execute-plan/<feature-name>/task-<N>.md`), and a reviewer gets the diff as a file (`git diff <base>..HEAD > .execute-plan/<feature-name>/review-<N>.diff`), not pasted text;
- follows PROC-013: no telling a reviewer what not to flag, no nested reviewer dispatch;
- returns at most about 15 lines: status (`DONE`, `DONE_WITH_CONCERNS`, `BLOCKED`, `NEEDS_CONTEXT`), commits, one line of test results, rulings it took, and the path of a fuller report if it wrote one.

A subagent's "no issues" or "nothing found" is confirmed with one targeted check before you rely on it (PROC-013).

## Step 2A: Execute Tasks (standard batch)

Add every task in the plan to your task list. Execute in batches of about 3 tasks, one implementer subagent per batch:

- For each task: mark in progress, follow its steps exactly, run its verifications, mark done in the task list and the ledger.
- After each batch, give the user one status line (tasks done, rulings taken) and carry on. Stop only on PROC-014's stop list or a failure you cannot fix.

## Step 2B: Execute Tasks (implementer plus reviewer)

Add every task in the plan to your task list. For each task, in sequence (never parallel; agents would conflict on shared files):

1. **Mark the task in progress** in the task list and the ledger.
2. **Dispatch the implementer** with the task file. It follows the task's TDD steps exactly (failing test, implement, pass), settles open choices by PROC-014 and reports them as rulings, and returns a status.
3. **If it reports `BLOCKED` or `NEEDS_CONTEXT`:** settle it from the sources if you can (ruling), otherwise ask; then re-dispatch.
4. **Dispatch one reviewer** with the task file and the review diff. It reads the code, not the implementer's summary, and returns two verdicts:
   - **Spec:** every requirement of the task is met, nothing missing, nothing extra;
   - **Quality:** structure, consistency with existing patterns, file size, type errors, redundant queries.

   Findings use the template in `.claude/agents/adversarial-reviewer.md`, rated by PROC-010. Anything it cannot judge from the diff it lists under `Declined to judge`; settle each of those yourself.

5. **Fix loop.** On a FAIL, resume the same implementer with the findings; re-review only what changed (PROC-010). After 3 rounds without a PASS, stop and put the open findings to the user.
6. **Mark the task done** once both verdicts pass. Deferred P4/P5 findings go in the ledger.

## Step 3: Post-Execution Quality Sequence

Once all plan tasks are complete and verified, run this sequence in order. Do not skip steps or proceed past a failure without resolving it.

### 3a. Code Review

Review all changed code for:

- Correctness against the spec
- Consistency with existing codebase patterns
- Security concerns (auth, validation, data exposure)
- Test coverage

Apply all improvements before continuing.

### 3b. Tests — First Pass

Run the full test suite:

```bash
cd apps/backend && bun scripts/run-tests.ts
```

For frontend tests:

```bash
cd apps/frontend && bun run test
```

Fix every failure before continuing. If a fix is non-trivial, stop and discuss with the user.

### 3c. Lint and Type Check

```bash
bun run lint
bun run type-check
```

Fix all issues — zero warnings required.

## Step 4: Verify Implementation

Invoke `verify-implementation` with the Skill tool (argument `<feature-name>`). Doing the checks inline would skip its commit and move-to-built steps.

If verification surfaces issues, fix them before proceeding. Re-run verification after fixes.

## Step 5: Check Open Questions

Read the spec. If it contains an **Open Questions** section with unresolved items, surface them:

> "**Note:** The spec for `<feature-name>` has unresolved open questions:
>
> [list each open question]
>
> Consider resolving these next — they may affect the feature's completeness or correctness."

## Step 6: Done

Announce completion:

> "`<feature-name>` is complete. All tests pass, code reviewed, verified, committed."

Then land the branch as `docs/3. architecture/landing.md` describes: merge `stage` in, gate once, open a PR to `stage`, and remove the worktree after it merges.

The PR body lists every ruling from the ledger (or `Rulings: none`) and the deferred P4/P5 findings. The final report to the user ends with three short lists: what was skipped, what was not checked, and the risks.
