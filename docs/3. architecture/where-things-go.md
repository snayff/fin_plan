# Where things go

How to decide where a piece of information belongs, so that each fact lives in exactly one place. Read this before adding to the rulebook, a design doc, configuration, an architecture doc or a ticket.

## The layers

| Layer                | Where                                                                  | Holds                                                                               | Changed by                                                                  |
| -------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Rulebook             | `docs/3. architecture/rulebook.md`, `rules/`                           | Binding constraints, each with a why and an enforcement value                       | Rewrite in place plus an ADR, with the user's approval (PROC-005, PROC-006) |
| Decision history     | `docs/3. architecture/adr/`                                            | Why a rule or structure was chosen                                                  | A new ADR that names what it supersedes; old ones are never edited          |
| Design docs          | `docs/2. design/`                                                      | What the product is, why, the design system, definitions, anchors                   | Edit freely, as long as nothing contradicts a rule                          |
| Architecture docs    | `docs/3. architecture/` (`system/`, `testing/`, `patterns/`)           | How the system and its tools work today                                             | Edit with the change they describe                                          |
| Configuration / data | the repo's config and data files                                       | The values the product uses (limits, thresholds, allowances, copy)                  | Edit; the project's checks validate it                                      |
| Tickets and plans    | GitHub issues, `docs/4. planning/`                                     | What will be built next, with acceptance criteria                                   | `/create-new-ticket`, `/progress-ticket`                                    |
| Built record         | `docs/5. built/`                                                       | What each completed feature was specified and planned as (kept; see ADR 0002)       | `/verify-implementation` moves a feature here                               |
| Project instructions | `.claude/CLAUDE.md`                                                    | Pointers and the few commands needed first. **No rules, no design, no code layout** | Only to add or fix a pointer or a command                                   |
| Agent tooling        | `.claude/skills/`, `.claude/agents/`, hooks in `.claude/settings.json` | Procedures Claude runs and their templates                                          | An enhancement ticket; vendored skills only by re-sync (`dev-tooling.md`)   |

Each fact lives in one layer. Lower layers cite higher ones by ID or section and never restate them.

## The placement test

Ask these in order. Stop at the first "yes".

1. **Is it a constraint that, if broken, is a defect a check or a review should catch?** Rulebook. State it as "must / never", give the why, and name the enforcement.
2. **Is it a value someone will tune (a limit, a threshold, an allowance, a string)?** Configuration or data. A design doc may state the current target and why, but the value that runs lives in configuration.
3. **Is it about what the product is, why a feature exists, how features relate, or a design question still open?** A design doc (`docs/2. design/`).
4. **Is it a description of how a tool, format or procedure works today?** An architecture doc (`docs/3. architecture/`). If it is a procedure Claude carries out step by step, it is agent tooling: a skill or an agent file.
5. **Is it a piece of work to do, with criteria for done?** A ticket, then a plan.
6. **Is it why we decided something?** An ADR.

If a statement mixes layers, split it. "The Wealth page shows the ISA allowance bar and the allowance is configurable" is a design fact (the bar) plus a rule (the allowance is configuration).

## Keeping the layers from overlapping

- **Cite, don't restate.** A design doc says "every route is authenticated (SEC-001)", not the rule's text. A rule may link to the design section that explains its context.
- **Contradictions go up, not sideways.** If a design change would contradict a rule, it is a rule change: stop, get the user's approval, write the ADR (PROC-005, PROC-006).
- **Specs point at the design doc.** When a feature's design changes, update the design doc first, then the spec.
- **Values live in configuration.** When a doc quotes a value, it is the current target; the configuration is authoritative.
- **Design-pattern documentation lives in `design-system.md`**, not in `.claude/CLAUDE.md` and not in a rule file; a rule in `UI` says what must hold and links the pattern.
- **Skills and agents cite rules by ID and design by section,** and do not restate them. The one exception is a template a dispatched agent needs whole, such as the P1 to P5 scale in `.claude/agents/adversarial-reviewer.md`: it may be restated in that agent file, and only there.
- **Owned and vendored skills.** A skill listed in `.claude/skills/skills-lock.json` is vendored: it comes from upstream and is never edited here. Every other skill is owned and follows PROC-012. A new owned skill also needs its own `!.claude/skills/<name>/` line in `.gitignore`, which ignores skills not named there.

## Examples

| Statement                                                      | Goes to                                   | Why                          |
| -------------------------------------------------------------- | ----------------------------------------- | ---------------------------- |
| "Every route uses `authMiddleware` unless listed as public."   | Rulebook (`SEC-001`)                      | A missing check is a defect. |
| "Rounded money uses `toGBP`, once, at a calculation's output." | Rulebook (`DOM-004`)                      | Shapes the code.             |
| "The ISA allowance for the tax year is a given amount."        | Configuration; the design doc may say why | A tuned value.               |
| "The Waterfall shows income, then committed spend, then…"      | Design doc                                | Intent.                      |
| "`bun run coverage:bump` raises the baseline."                 | Architecture doc (`dev-tooling.md`)       | How a tool works today.      |
| "Add CSV export to reports."                                   | Ticket                                    | Work to do, with criteria.   |
| "We made `main` production and `stage` the default branch."    | ADR (0003)                                | Why.                         |
