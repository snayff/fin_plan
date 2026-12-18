# UX critique

An optional step of `verify-implementation` for a feature with new or changed UI. It judges the experience, not the code.

## Dispatch

Dispatch a general-purpose agent (model `sonnet`). Give it only:

- the Step 3 screenshots, as file paths;
- the spec's user flows;
- `docs/2. design/design-anchors.md`, `docs/2. design/design-philosophy.md` and `docs/2. design/copy.md`.

Do not give it lint, test, review or gate output. A critic that knows the build passed is easier on what it sees. Do not tell it what not to flag (PROC-013).

## What it scores

It scores each heuristic 0 to 4 against the calibration below, and gives one finding for any score under 3:

1. **Status is visible:** saving, pending, stale and failed states can be told apart.
2. **Words match the user's:** terms follow `definitions.md` and `copy.md`, with no internal jargon.
3. **Control and undo:** the user can leave, cancel or undo without losing work.
4. **Consistency:** it matches the panel anatomy and components in `design-system.md`.
5. **Errors are prevented, then explained:** invalid input is hard to enter, and an error says what happened and how to recover.
6. **Recognition over recall:** the user never needs to remember a value from another screen.
7. **Focus:** each screen has one clear next action, and nothing competes with the amounts.
8. **Calm:** no unnecessary motion, colour or emphasis, in line with the design philosophy.

## Calibration

- **4:** nothing to improve.
- **3:** a minor issue that would not slow a first-time user. This is the usual score for good, shipped UI.
- **2:** a first-time user hesitates or has to look twice.
- **1:** a first-time user takes a wrong turn and has to recover.
- **0:** the flow fails or misleads.

A score with no screenshot or flow step to point at defaults to 3. Most good UI scores mostly 3s, and a run of 4s needs a reason.

## Findings

Findings use the reviewer template in `.claude/agents/adversarial-reviewer.md`, rated by PROC-010. A UX finding is usually P3 or P4; it is P2 only when a journey cannot be completed.
