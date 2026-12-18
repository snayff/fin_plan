# TEST — Tests and the test suite

See `docs/3. architecture/rulebook.md` for the entry format and enforcement values. The layers and run commands are in `docs/3. architecture/testing/_testing_readme.md`.

### TEST-001 — Expected results come from an independent source

- **Rule:** A test's expected result is taken from the rule, the design doc, the acceptance criterion, a hand calculation, a brute-force reference or a planted case, never from running the code under test and copying what it gave.
  A pin (a snapshot, a golden file, a hash, a recorded response) shows that behaviour changed and says nothing of whether it was right, so a pin is never the only verifier of an acceptance criterion.
- **Why:** The same author, usually the same session, writes the code and its test. A test that restates what the code does passes on a misread requirement and fails only on change.
- **Applies to:** all
- **Pattern:** a price calculation checked against figures worked out by hand in the test's comment; a search result checked against a brute-force filter of the same fixture.
- **Anti-pattern:** rendering a component, reading the output and saving it as the snapshot; a criterion "totals are correct" verified by a new snapshot alone.
- **Enforcement:** reviewed.

### TEST-002 — A behavioural test is shown to fail

- **Rule:** A behavioural test (one that protects a behaviour for as long as the behaviour exists) is seen red before it is trusted: written and run before the code that makes it pass, or run against its subject deliberately broken.
  The reviewer of a change (the `adversarial-reviewer` agent) breaks the subject of a sample of its new tests and names, in the review, the tests that went red and any break that nothing caught.
- **Why:** A test that cannot fail is cost with no protection, and nothing else tells it apart from one that can.
- **Applies to:** all
- **Anti-pattern:** an assertion that restates the arrangement; a test whose only check is that nothing threw; a mock that returns the value the test then asserts.
- **Enforcement:** reviewed (agent `adversarial-reviewer`, called by `/verify-implementation`).

### TEST-003 — Behaviour is asserted through the surface its user sees

- **Rule:** A behavioural test asserts what the user or caller can observe: rendered output, responses, stored records, emitted events, exit codes.
  It does not assert private state, the order of internal calls, the shape of a type or the text of a source file.
  Structure is checked by the structure checks alone (lint, type checks, dependency rules), which are a kind of their own and the only checks that read source.
- **Why:** A test tied to how the code is built breaks on every refactor that keeps behaviour, and each such break costs a gate and teaches nothing.
- **Applies to:** all
- **Anti-pattern:** asserting that a component's internal state has a field; selecting by a CSS class where a role or label would do; asserting a mock was called with exact arguments where the outcome could be asserted.
- **Enforcement:** reviewed.

### TEST-004 — Mechanisms are tested on fixtures, not production data

- **Rule:** A test of a mechanism builds its world from a fixture or factory, never from production configuration or seed data.
  Production data is judged by its own checks, which hold for any data: it loads, validates against its schema, resolves every reference, and every entry is usable.
  No test pins a production value, a production list of IDs or a production count.
- **Why:** Values, rosters and copy change often. A test that pins them goes red on every intended change, and a test of a mechanism that leans on them fails for a reason that is not the mechanism's.
- **Applies to:** all
- **Anti-pattern:** asserting that the production plan list holds three named plans; a test that loads the production feature-flag file to borrow a flag.
- **Enforcement:** reviewed.

### TEST-005 — A fault's examples live at one layer, the cheapest that can show it

- **Rule:** The worked examples of a fault are written once, at the lowest layer of the testing readme (`testing/_testing_readme.md`) that can show it; a higher layer may find the same fault again and is not written to restate examples.
  A unit test starts no browser or server. An end-to-end test is written only for what a lower layer cannot show.
- **Why:** The same example at two layers costs twice to run and twice to change, and the dearer copy hides how little the cheaper one costs.
- **Applies to:** all
- **Enforcement:** reviewed.

### TEST-006 — A gate test passes or fails for the product alone

- **Rule:** A test in the fast gate does not depend on wall time, the machine's load, a fixed port, the network, a shared folder, shared database state or the order tests run in.
  A test that must measure time or drive an outside system is outside the fast gate, in a category of its own.
  A red run whose cause is not the product (a `flake` or the `environment`) is a defect of the test: it is tagged, and a test so tagged twice leaves the fast gate until it is fixed.
  A red test is never made green by running it again.
- **Why:** Several sessions may share one busy machine, so load is the normal case. A gate that is red for reasons other than the product is rerun, not read, and then a real failure is rerun too.
- **Applies to:** all
- **Enforcement:** reviewed.

### TEST-007 — A failure says what broke and how to repeat it

- **Rule:** A failing test names the case that failed and the value it expected and got; a seeded or generated case names its seed and the command that runs it alone.
  A test that judges many cases reports each failing case by name, not the first or a count.
- **Why:** A failure that must be debugged to be understood is slower to fix than the fault it found, and is the first to be dismissed as a flake.
- **Applies to:** all
- **Anti-pattern:** an assertion in a loop over thirty inputs that reports only that one failed; one test that walks eleven situations and reports a number with no situation named.
- **Enforcement:** reviewed.

### TEST-008 — Tests run through the package scripts, never bare `bun test` for the backend

- **Rule:** Tests run through each package's `test` script (`bun test --parallel`, which gives every file a fresh global so `mock.module()` cannot leak between files). The backend goes through `apps/backend/scripts/run-tests.ts` (`cd apps/backend && bun run test`, or `bun scripts/run-tests.ts [filter]`), never bare `bun test`: it migrates the test database and clones it once per worker, since the DB-backed tests empty every table. A test file never relies on state another file set up.
- **Why:** A mock or a row left by one file would make the result depend on the order files ran; the backend runner is what gives each worker its own database.
- **Applies to:** backend, frontend
- **Enforcement:** automated (the `test` scripts and CI call the runner).

### TEST-009 — Frontend HTTP is mocked with MSW

- **Rule:** Frontend tests mock HTTP at the network boundary with MSW, not by stubbing the API client or `fetch` per test.
- **Why:** The client, its error handling and its auth refresh are part of the behaviour under test (TEST-003); stubbing them hides the failures a user would see.
- **Applies to:** frontend
- **Enforcement:** reviewed.

### TEST-010 — Coverage never falls: the per-package ratchet

- **Rule:** Whole-codebase line and function coverage of each package is gated by `scripts/check-coverage.ts` against `coverage-baseline.json`: a drop of more than 1 percentage point on any metric for any package fails CI, and the fixed floor holds. The baseline is raised with `bun run coverage:bump` once a gain is made, and reset only when the measurement itself changes, using CI's numbers (Bun counts lines differently on Windows). Coverage is never reported as a per-file mean.
- **Why:** A mean of per-file percentages misreported coverage and could never trend to the target, since every new test file dragged it down. A ratchet makes gains permanent.
- **Applies to:** all
- **Enforcement:** automated (`bun run coverage:check`, in CI). How the measurement works: `docs/3. architecture/dev-tooling.md`.
