---
name: progress-ticket
description: Use when a finplan GitHub issue should move to its next stage, or an enhancement or bug ticket should be implemented. Invoke with `/progress-ticket <issue-number>`.
---

# Progress Ticket (finplan)

Advances a ticket by exactly one stage, doing all the bookkeeping so the process is identical every time. Structure and stage→command mapping come from `docs/3. architecture/issue-workflow.md` — the single source of truth.

## On Invocation

**Announce:** "Progressing ticket #<N>. I'll find the next step, run it, and update the ticket."

## Step 1: Read the ticket

```bash
gh issue view <N> --json number,title,labels,body
```

Note the track label (`feature`, `enhancement`, or `bug`) and the **slug** from the body. Verify the current branch with `git branch --show-current` before any commit.

## Step 2a: Enhancement / Bug track

1. Work in a worktree on a branch off `stage`, prefixed with the track label (PROC-001): `git fetch origin && git worktree add .claude/worktrees/<slug> -b <enhancement|bug>/<slug> origin/stage`, then `bun install --frozen-lockfile` there.
2. Implement test-first: write a failing test, make it pass, then tidy up. Settle open choices from the sources and record each as a ruling (PROC-014); stop and ask only on PROC-014's stop list.
3. Land it as `docs/3. architecture/landing.md` describes (merge `stage` in, gate once with `bun run lint && bun run type-check && bun run test`). Fix all failures.
4. **Ruling check.** If the change carries a ruling that no source settled, or touches UI, an API route, a schema or a calculation, dispatch the `adversarial-reviewer` agent (model `sonnet`) for a ruling check only, with the rulings and the diff as a file. Fix any P1 to P3 it finds before opening the PR.
5. Tick the "Done when" boxes in the issue body (`gh issue edit <N> --body ...`).
6. Open a PR into `stage` with `Closes #<N>`. Its body lists the rulings (or `Rulings: none`) and ends with what was not checked.

## Step 2b: Feature track

1. Find the **first unticked box** in the Pipeline checklist — that is the current stage.
2. Run the mapped command for that stage:

   | Box    | Command                         |
   | ------ | ------------------------------- |
   | Design | `/write-design <slug>`          |
   | Spec   | `/write-spec <slug>`            |
   | Plan   | `/write-plan <slug>`            |
   | Build  | `/execute-plan <slug>`          |
   | Verify | `/verify-implementation <slug>` |

3. **Respect the gate.** Design/Spec/Plan skills each have built-in user approval — stop there. Never chain multiple stages in one invocation.
4. On stage completion, update the issue body: tick the box and paste the artifact link (e.g. `docs/4. planning/<slug>/design.md`). Use `gh issue edit <N> --body ...`.
5. Do **not** touch the `ready-to-build` label — the `ticket-labels` Action manages it automatically when the Plan box is ticked.
6. Commit any artifact/doc changes on the appropriate branch (`feature/<slug>`), verifying the branch first.

## Step 3: Report

State which stage was completed, the artifact produced, and what the next stage will be.

## Privacy

Generated docs are public (see `docs/3. architecture/issue-workflow.md` → Privacy rules). Keep personal/financial/infra detail out of every artifact.
