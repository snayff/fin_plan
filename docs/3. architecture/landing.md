# Landing

How a branch lands on `stage` and how `stage` is released to `main`. The rule is PROC-002 and PROC-011. Adapted from the ways-of-working kit's landing procedure, with its fast-forward steps replaced by finplan's PR and squash flow (ADR 0001).

Run these in the branch's worktree unless a step says otherwise.

## Feature branch to `stage`

1. **Merge `stage` into the branch** (`git merge stage`) before gating, so a conflict shows early. Resolve any conflict in the branch and commit.
   - After a merge, compare each touched file with both parents (`git diff --numstat HEAD^1 HEAD`, `git diff --numstat HEAD^2 HEAD`). A file that became empty or lost most of its lines is a bad merge: fix it before going on.
   - Where the branch and `stage` both moved a version or `bun.lock`, regenerate it with `bun install` rather than merging text.
2. **Run the gate once, on this exact merged commit:** `bun run lint && bun run type-check && bun run test`. A tree that already passed on the same commit is not gated again. Where the change touched user-facing pages, also open the changed pages and read them.
3. **Reachability:** check the diff for new routes, pages, menu entries, settings and endpoints that a later change completes. Keep them behind a flag or unlinked until then.
4. **Open the PR to `stage`** (never `main`). CI runs on the PR; auto-merge is enabled on a non-draft PR to `stage` and squashes on green.
5. **If `stage` moved** while the PR was open, merge it in again. A commit that touches only documents needs no new gate; anything that touches code repeats step 2.
6. **Do not run a gate after the squash.** It adds no code, and CI already ran on the merged result.
7. **Close out:** remove the branch's worktree and local branch once the PR has merged (`git worktree remove`, `git branch -D`). A worktree with uncommitted or unmerged work is left alone and named in the report.

## `stage` to `main` (release)

A release PR from `stage` into `main`, merged with a merge commit (the "Protect Main" ruleset allows nothing else). Auto-merge is never enabled on it. Never open a PR with `main` as its head; to sync a release back into `stage`, cut a temporary branch (`system/deployment.md`).

## Saving work in progress

`sh scripts/checkpoint.sh` saves the worktree's uncommitted work to `refs/checkpoints/<branch>` without touching the branch, index or working tree; `--restore` writes it back and `--drop` deletes it. Use it before a risky merge or when a long agent run might be interrupted.
