# Rulebook

The current rules for finplan: current state only. When a rule changes it is rewritten in place and the change is recorded in an ADR (`docs/3. architecture/adr/`) where it settles a decision. Read ADRs only for history.

**How to use it:** find the rules that apply to what you are touching in the table below, then read only those category files in `docs/3. architecture/rules/`. Read all of a category you are working in.

**What is not here.** What the product is and why is in `docs/2. design/`. How the system and its tools work today is in the rest of `docs/3. architecture/`. Deciding where a new piece of information belongs: `docs/3. architecture/where-things-go.md`.

## Entry fields

**Rule** · **Why** · **Applies to** (tags below) · **Enforcement** · **Origin** (an accepted ADR, where one exists). **Pattern** and **Anti-pattern** are added where an example prevents likely mistakes.

**Enforcement values:**

| Value                 | Meaning                                                                             |
| --------------------- | ----------------------------------------------------------------------------------- |
| `automated`           | A check exists and runs in CI or a hook. The rule file names the check.             |
| `automated-on-demand` | A check exists and runs only when asked for.                                        |
| `planned-automated`   | Will be automated; the check does not exist yet. Treat as `reviewed` until it does. |
| `reviewed`            | Checked by a human or Claude in review, against this rule.                          |
| `advisory`            | Guidance; no check.                                                                 |

Where only part of a rule is checked today, the entry starts with the value for what runs now and says which part is not.

**Applies-to tags:** `frontend`, `backend`, `data`, `infra`, `process`, `all`.

**IDs** are stable and never reused. A retired rule is recorded only in the ADR that retires it; the gap in numbering is intentional.

## When touching … read …

| Working on                                                                                                                 | Read                                                                             |
| -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Branches, PRs, tickets, docs, ADRs, reviews, defects, landing, skills, agents, subagent dispatch, open choices during work | `PROC`                                                                           |
| Lint, types, packages, shared schemas, migrations, line endings, hooks                                                     | `CODE`                                                                           |
| Pages, panels, components, colours, borders, copy                                                                          | `UI`, then `docs/2. design/design-system.md`; for copy, `docs/2. design/copy.md` |
| Waterfall, contributions, households, money, dates                                                                         | `DOM`                                                                            |
| Routes, auth, households, errors, audit, repository contents                                                               | `SEC`                                                                            |
| Tests, fixtures, mocks, coverage                                                                                           | `TEST`, then `testing/_testing_readme.md`                                        |
| Workflows, build, deploy, release, dependency audit                                                                        | `CI`                                                                             |
| Deciding where information belongs                                                                                         | `where-things-go.md`                                                             |

## Index

| ID                        | Title                                                                            | Applies to        |
| ------------------------- | -------------------------------------------------------------------------------- | ----------------- |
| [PROC-001](rules/PROC.md) | Work happens on feature branches in worktrees                                    | process           |
| [PROC-002](rules/PROC.md) | Flow: feature to `stage` by squash, `stage` to `main` by merge commit            | process           |
| [PROC-003](rules/PROC.md) | Work is tracked on tickets in one of three tracks                                | process           |
| [PROC-004](rules/PROC.md) | The repo is public: nothing private goes in an issue                             | process           |
| [PROC-005](rules/PROC.md) | Rule conflicts need explicit approval                                            | process           |
| [PROC-006](rules/PROC.md) | Rule changes rewrite in place with an ADR                                        | process           |
| [PROC-007](rules/PROC.md) | Documentation follows five principles                                            | process           |
| [PROC-008](rules/PROC.md) | Read the specs before building                                                   | process           |
| [PROC-009](rules/PROC.md) | Long-running work reports status at least every 30 minutes                       | process           |
| [PROC-010](rules/PROC.md) | Defects are rated P1 to P5                                                       | process           |
| [PROC-011](rules/PROC.md) | Merge `stage` in before gating, gate once, and check the merge                   | process           |
| [PROC-012](rules/PROC.md) | Skill files stay small and say when to use them                                  | process           |
| [PROC-013](rules/PROC.md) | A dispatched reviewer is not steered, and an absence claim is checked            | process           |
| [PROC-014](rules/PROC.md) | Claude decides from the sources, records each ruling, and stops on the stop list | process           |
| [CODE-001](rules/CODE.md) | Lint and type-check after every logical group of changes                         | all               |
| [CODE-002](rules/CODE.md) | Zero lint warnings; fix every error, including unused imports                    | all               |
| [CODE-003](rules/CODE.md) | TypeScript is strict, with unused values prefixed `_`                            | all               |
| [CODE-004](rules/CODE.md) | Bun is the package manager                                                       | all               |
| [CODE-005](rules/CODE.md) | Shared schemas live in `packages/shared`                                         | frontend, backend |
| [CODE-006](rules/CODE.md) | Database changes ship with a migration                                           | backend, data     |
| [CODE-007](rules/CODE.md) | Line endings are LF everywhere                                                   | all               |
| [CODE-008](rules/CODE.md) | A hook bypass is allowed only because CI re-runs the checks                      | all               |
| [CODE-009](rules/CODE.md) | Dependencies are pinned to exact versions                                        | all               |
| [UI-001](rules/UI.md)     | No hardcoded colours                                                             | frontend          |
| [UI-002](rules/UI.md)     | No dashed borders                                                                | frontend          |
| [UI-003](rules/UI.md)     | Every page is a `TwoPanelLayout` with the standard scroll anatomy                | frontend          |
| [UI-004](rules/UI.md)     | Left panels use the standard building blocks                                     | frontend          |
| [UI-005](rules/UI.md)     | Right panels use the standard header, states and add button                      | frontend          |
| [UI-006](rules/UI.md)     | Text styling and tooltips follow the design system                               | frontend          |
| [UI-007](rules/UI.md)     | The product is named "finplan"                                                   | all               |
| [UI-008](rules/UI.md)     | Motion eases out, names what it transitions and keeps opacity when reduced       | frontend          |
| [UI-009](rules/UI.md)     | Money amounts are never truncated                                                | frontend          |
| [DOM-001](rules/DOM.md)   | Contributions flow from the Discretionary waterfall                              | frontend, backend |
| [DOM-002](rules/DOM.md)   | A household always has at least one member                                       | frontend, backend |
| [DOM-003](rules/DOM.md)   | `formatCurrency` is given the `showPence` setting                                | frontend          |
| [DOM-004](rules/DOM.md)   | Money is rounded once, with `toGBP`, at a calculation's output                   | frontend, backend |
| [DOM-005](rules/DOM.md)   | Day-based backend calculations use UTC calendar days                             | backend           |
| [SEC-001](rules/SEC.md)   | Every route is authenticated unless it is listed as public                       | backend           |
| [SEC-002](rules/SEC.md)   | One authorisation module                                                         | backend           |
| [SEC-003](rules/SEC.md)   | `householdId` comes from the middleware only                                     | backend           |
| [SEC-004](rules/SEC.md)   | Throw errors, don't build error replies inline                                   | backend           |
| [SEC-005](rules/SEC.md)   | Every mutation is audited                                                        | backend           |
| [SEC-006](rules/SEC.md)   | No `any` in security paths                                                       | backend, frontend |
| [SEC-007](rules/SEC.md)   | Auth errors don't reveal whether an account exists                               | backend           |
| [SEC-008](rules/SEC.md)   | Not found and not owned look the same                                            | backend           |
| [SEC-009](rules/SEC.md)   | No real personal data in the repository                                          | all               |
| [TEST-001](rules/TEST.md) | Expected results come from an independent source                                 | all               |
| [TEST-002](rules/TEST.md) | A behavioural test is shown to fail                                              | all               |
| [TEST-003](rules/TEST.md) | Behaviour is asserted through the surface its user sees                          | all               |
| [TEST-004](rules/TEST.md) | Mechanisms are tested on fixtures, not production data                           | all               |
| [TEST-005](rules/TEST.md) | A fault's examples live at one layer, the cheapest that shows it                 | all               |
| [TEST-006](rules/TEST.md) | A gate test passes or fails for the product alone                                | all               |
| [TEST-007](rules/TEST.md) | A failure says what broke and how to repeat it                                   | all               |
| [TEST-008](rules/TEST.md) | Tests run through the package scripts, never bare `bun test` for the backend     | backend, frontend |
| [TEST-009](rules/TEST.md) | Frontend HTTP is mocked with MSW                                                 | frontend          |
| [TEST-010](rules/TEST.md) | Coverage never falls: the per-package ratchet                                    | all               |
| [CI-001](rules/CI.md)     | One setup, one build, no pinned Bun version                                      | infra             |
| [CI-002](rules/CI.md)     | Actions are pinned by commit SHA                                                 | infra             |
| [CI-003](rules/CI.md)     | The security audit runs on a schedule and on dependency changes                  | infra             |
| [CI-004](rules/CI.md)     | Deploy depends on every check job                                                | infra             |
