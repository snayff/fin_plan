---
name: learn-from-corrections
description: Use at the end of a finplan session, or when the user asks, to turn the corrections they made during the session into proposed changes to rules, design docs, skills or checks. Invoke with `/learn-from-corrections`.
---

# Learn from corrections (finplan)

Reads this session for the places the user corrected Claude, and proposes changes so the same correction is not needed again. It proposes, then stops. It never edits a rule, design doc, skill or check without the user's approval (PROC-005, PROC-006).

## Step 1: Find the corrections

Go back through the session and list each time the user:

- rejected or reversed something Claude did or proposed;
- restated a preference, standard or constraint;
- overturned a stated assumption or a ruling (PROC-014).

For each, note what Claude did, what the user wanted instead, and **the user's own reason**, quoted where they gave one. A correction with no stated reason is listed with "reason not given"; do not invent one.

Drop corrections that were about this task only (a one-off choice of wording, a scope cut for this ticket). Keep those that would recur.

## Step 2: Check what already covers it

For each kept correction, search the rulebook (`docs/3. architecture/rulebook.md` and the rule files), the design docs in `docs/2. design/`, the skills and the agent files:

- **Already written down, and Claude missed it:** the fix is to make it easier to find or to check (a better "when touching" row, a lint rule, a test), not a second copy (PROC-007).
- **Written down, but the written version disagrees with the user:** the fix is to rewrite it in place (PROC-006).
- **Not written down:** it needs a home.

## Step 3: Place each one

Run the placement test in `docs/3. architecture/where-things-go.md` to decide where each change belongs: a rule, a design doc, an architecture doc, a skill or agent file, config, or a ticket.

**Prefer a check over prose.** If the correction can be caught by lint, a type, a test or a script, propose that first and name the rule it enforces. Prose is the fallback.

## Step 4: Propose, then stop

Present one table, numbered so the user can answer "yes to 1 and 3":

| #   | Correction (user's reason) | Covered now? | Proposed change | Where (path or rule ID) | Check or prose | ADR needed? |
| --- | -------------------------- | ------------ | --------------- | ----------------------- | -------------- | ----------- |

An ADR is needed only when the change settles a decision with a real alternative or changes a rule's meaning (PROC-006).

Then stop. Make no edits in this skill. Each approved item becomes a ticket through `/create-new-ticket`, or is made directly if the user says so, on a branch in a worktree (PROC-001).
