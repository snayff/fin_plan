# PROC — Process

See `docs/3. architecture/rulebook.md` for the entry format and enforcement values. The ticket procedure is `docs/3. architecture/issue-workflow.md`; the landing procedure is `docs/3. architecture/landing.md`.

### PROC-001 — Work happens on feature branches in worktrees

- **Rule:** Every session that changes code or docs works in its own `git worktree` on its own feature branch, off `stage`. Nothing is committed directly to `main`; direct commits to `stage` are for hotfixes only. Before starting, check the branch with `git branch --show-current`. A session never edits, stashes, resets or cleans another session's files.
- **Why:** Uncommitted work from several sessions in one checkout blocks merges on shared files, and a commit on the wrong branch reaches production.
- **Applies to:** process
- **Enforcement:** reviewed. `main` is protected by the "Protect Main" ruleset.

### PROC-002 — Flow: feature to `stage` by squash, `stage` to `main` by merge commit

- **Rule:** A feature branch merges into `stage` by squash merge, after local test runs prove it stable. `stage` merges into `main` by merge commit (a release PR). PRs target `stage` unless a release is explicitly intended. A PR never has `main` as its head branch (auto-delete-head-branches would remove it): cut a temporary branch instead (`docs/3. architecture/system/deployment.md`). `main` is never deleted.
- **Why:** `main` is what Coolify clones on every deploy. Squash keeps `stage` readable; the merge commit keeps releases traceable.
- **Applies to:** process
- **Origin:** ADR 0003.
- **Enforcement:** automated for the `main` rules (the "Protect Main" ruleset allows only merge commits into it); reviewed for the rest.

### PROC-003 — Work is tracked on tickets in one of three tracks

- **Rule:** Work is a GitHub issue on exactly one track: `feature` (Design → Spec → Plan → Build → Verify), `enhancement` or `bug` (implemented directly). Tickets are created with `/create-new-ticket` and advanced with `/progress-ticket <N>`, never ad hoc, so the structure matches `issue-workflow.md`. Stage is tracked by the checklist in the issue body.
- **Why:** One anatomy means the skills can read every ticket, and the checklist is the one place to look for where a ticket is up to.
- **Applies to:** process
- **Enforcement:** reviewed (skills `create-new-ticket`, `progress-ticket`); `ready-to-build` is automated by `.github/workflows/ticket-labels.yml`.

### PROC-004 — The repo is public: nothing private goes in an issue

- **Rule:** No personal, financial or infrastructure detail goes in an issue, a PR or a generated doc. A security weakness is reported through a private Security Advisory, never a public issue.
- **Why:** Everything in the repository and its issues is world-readable and may be indexed.
- **Applies to:** process
- **Enforcement:** reviewed for issues; automated for repository files (SEC-009).

### PROC-005 — Rule conflicts need explicit approval

- **Rule:** Before building, check the work against the rulebook. Any conflict needs the user's explicit approval before proceeding: change the rule, document an exception, or change the work. Record the outcome on the ticket.
- **Why:** Rules are the agreed standard; only the user changes them.
- **Applies to:** process
- **Enforcement:** reviewed (skills `write-design`, `write-spec`, `write-plan`, `progress-ticket`).

### PROC-006 — Rule changes rewrite in place with an ADR

- **Rule:** Changing a rule means rewriting it in its category file. A change that settles a decision with a real alternative or a non-obvious reason, or changes what a rule means, is recorded in an ADR in the same commit; one that only moves a number or fixes a wording or path is not, and its reason goes in one line in the rule's Why. Superseded rules are not kept in the rulebook. An accepted ADR is never edited, not even its Status. To change or reverse a decision, write a new ADR from `adr/0000-template.md` whose `Supersedes` line names the old one and restates what still stands of it. Take the number after the highest on `stage` and on every open branch.
- **Why:** Claude reads one current state, and history lives in ADRs. An ADR edited after the fact no longer reads as it did when it was decided.
- **Applies to:** process
- **Enforcement:** reviewed, with git history, for ADRs left unedited. Planned: a check that `adr/INDEX.md` matches the ADR files.

### PROC-007 — Documentation follows five principles

- **Rule:** (1) One source of truth: each fact has one owner; code and tools own commands, layout and schemas, and a doc that shows them is generated or checked. (2) No history unless material: a record stays only if it explains why something current is as it is and neither the code nor git can show that. ADRs are material; reviews, drafts and spike reports are not. The exception is `docs/5. built/`, which keeps each completed feature's design, spec and plan (ADR 0002). (3) Mandatory reading justifies its inclusion: a document is mandatory only if reading it improves a decision, and detail needed only when touching one thing is signposted. (4) Signpost, don't repeat: point to a fact's owner by a stable reference (path, rule ID, ADR number, command). (5) Claims about code are checked or generated: a statement about what the code contains or does comes from the code or is checked against it by a test or a command.
- **Why:** Prose that nothing verifies drifts, and history and repetition make the current state hard to find.
- **Applies to:** process
- **Origin:** ADR 0001, ADR 0002.
- **Enforcement:** automated for repo paths cited in the rule files, `rulebook.md`, `where-things-go.md` and owned skills (`scripts/doc-paths.test.ts` fails when one no longer exists); reviewed for the rest. Another example of principle 5: `scripts/bun-version.test.ts` fails when a pinned Bun version drifts.

### PROC-008 — Read the specs before building

- **Rule:** Before implementing any feature, read `docs/2. design/design-anchors.md` first, then the parts of `design-system.md`, `definitions.md` and the feature's folder in `docs/4. planning/` that the work touches.
- **Why:** The anchors are non-negotiable product invariants, and the cheapest place to find a conflict is before the code exists.
- **Applies to:** process
- **Enforcement:** reviewed (skills `write-design`, `write-spec`, `write-plan`, `execute-plan`).

### PROC-009 — Long-running work reports status at least every 30 minutes

- **Rule:** A process expected to run over 5 minutes (a gate, a test run, a build, a subagent) runs in the background and reports one terse status line at least every 30 minutes, with detail only for a change or a blocker. Work pauses while it waits on the user.
- **Why:** Silent long runs hide stalls, and verbose updates bloat context.
- **Applies to:** process
- **Enforcement:** advisory (also in the user's personal instructions).

### PROC-010 — Defects are rated P1 to P5

- **Rule:** A defect, whether a bug ticket or a finding of a review or check, is rated by what the user can still do:
  - **P1:** the app crashes, data is lost or corrupted, or security is breached.
  - **P2:** an outcome cannot be reached at all, or a journey cannot be completed.
  - **P3:** an outcome can be reached, or a journey completed, but only by a workaround.
  - **P4:** there is unintended friction in completing a journey or reaching an outcome.
  - **P5:** a nit, or a non-blocking visual issue.

  A defect that fits two levels takes the more severe. A review or check blocks on P1, P2 and P3; P4 and P5 are reported and do not block. Every `bug` ticket carries one `priority: p1` to `p5` rating. A review after the first reads only the code changed since the last round, and a bug it finds sends it looking for more of the same in the whole change, so they are fixed together.

  Every finding names a concrete case that goes wrong and its evidence (`file:line`, a command and its output); a worry with no case is not a finding. A review says what it did not check. A finding rejected in one round is passed to the next round with the reason it was rejected, and is raised again only with new evidence. The finding format is the template in `.claude/agents/adversarial-reviewer.md`.

- **Why:** A rating defined by the outcome gives the same defect the same level whoever rates it, and what blocks a build and what waits is read from the level. A finding without a case cannot be fixed or refuted, an unstated gap reads as a pass, and a rejected finding raised again every round costs a round each time.
- **Applies to:** process
- **Origin:** ADR 0001, ADR 0004.
- **Enforcement:** reviewed (agent `adversarial-reviewer`; skill `verify-implementation`). The bug form asks for the rating.

### PROC-011 — Merge `stage` in before gating, gate once, and check the merge

- **Rule:** A branch merges `stage` in before its landing gate, so a conflict shows early. After a merge, each touched file is compared with both parents (`git diff --numstat HEAD^1 HEAD`, `git diff --numstat HEAD^2 HEAD`); a file that became empty or lost most of its lines is a bad merge, fixed before going on. A version or lockfile both sides moved is regenerated with the tool, not merged as text. The gate runs once on the exact merged commit; a tree that already passed on the same commit is not gated again. A new route, page, menu entry, setting or endpoint that a later change completes stays behind a flag or unlinked until then.
- **Why:** A merge that silently empties a file passes a green gate. Gating the same commit twice costs time and shows nothing new, and a half-built path reachable by a user is a defect.
- **Applies to:** process
- **Origin:** ADR 0001.
- **Enforcement:** reviewed. Steps: `docs/3. architecture/landing.md`.

### PROC-012 — Skill files stay small and say when to use them

- **Rule:** An owned skill's `SKILL.md` stays under the size limit set in `scripts/skill-files.test.ts`; detail it needs only sometimes moves to a file beside it (for example `references/`), read at the step that needs it. Its frontmatter has a `name` matching its folder and a `description` that says when to use the skill, starting "Use", not a summary of its steps. Owned skills are those not listed in `.claude/skills/skills-lock.json`; vendored skills are exempt and are never edited in place (`dev-tooling.md`).
- **Why:** After a compaction, a skill is re-attached cut to a fixed length, so instructions past the cut are lost silently. An agent given a summary of the steps in the description follows the summary instead of reading the skill.
- **Applies to:** process
- **Origin:** ADR 0004.
- **Enforcement:** automated for size, `name` and the description's opening word (`scripts/skill-files.test.ts`); reviewed for whether the description says when rather than how.

### PROC-013 — A dispatched reviewer is not steered, and an absence claim is checked

- **Rule:** A brief to a reviewing agent never tells it what not to flag and never caps the severity it may give. The one exception is a finding rejected in an earlier round, which is passed on with its reason (PROC-010) and may be reopened on new evidence. A dispatched agent does not dispatch reviewers of its own. A subagent's claim that something is absent ("no issues", "no match", "nothing uses it") is confirmed by one targeted check before anything relies on it.
- **Why:** A steered reviewer confirms the author, and nobody can tell from its report. Nested reviewers repeat the same review at double the cost. An absence claim is the easiest one for an agent to get wrong and the hardest for a reader to notice.
- **Applies to:** process
- **Origin:** ADR 0004.
- **Enforcement:** reviewed.

### PROC-014 — Claude decides from the sources, records each ruling, and stops on the stop list

- **Rule:** When work leaves a choice open, Claude settles it from the sources, in this order: a rule; a design anchor; a design doc; the spec; the plan (the spec wins where they disagree); the ticket's goal or acceptance criteria; an existing codebase pattern that contradicts nothing above it and is not known drift. A choice none of these settle is made by Claude only if it is reversible and changes none of: UI text or layout, an API contract, a stored data shape, a calculation's output, an acceptance criterion. A stated assumption the user approved at a stage's approval gate is a source for that feature, at the rank of the document it was approved in. Every decision taken this way is recorded as a ruling, `what — rung — source — cost if wrong`, where the source is a rule ID or a file path, and the rulings are listed in the PR body (`Rulings: none` when there are none). Claude stops and asks, whatever the sources say, when: the work would break a rule (PROC-005) or two rules disagree; it conflicts with `docs/2. design/design-anchors.md`; a spec or plan contradicts the ticket's goal, or a requirement has two readings that differ in any of the things listed above; a schema change or a new dependency is needed that the approved plan does not name (CODE-006, CODE-009); anything could put personal data, infrastructure detail or a security weakness in the repository (PROC-004, SEC-009); or the action is destructive, irreversible, security-sensitive or has an effect outside the repository. Questions go to the user in batches of up to five.
- **Why:** Most choices in a build are already settled by something written down, and asking about them costs the user's time without changing the outcome. The stop list keeps the choices that do change the outcome with the user, and a recorded ruling with a checkable source lets a reviewer find a wrong one.
- **Applies to:** process
- **Origin:** ADR 0004.
- **Enforcement:** reviewed. The `adversarial-reviewer` agent re-derives each ruling, opens its source and reports a decision in the diff that has no ruling. On the enhancement and bug track the reviewer's ruling check runs when a PR carries a ruling not settled by a source, or touches UI, an API route, a schema or a calculation.
