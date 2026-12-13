# DOM — Domain rules

See `docs/3. architecture/rulebook.md` for the entry format and enforcement values. The product model (the Waterfall: income → committed spend → discretionary spend → surplus; multi-member households; forecasting and cashflow; gifts; assets and accounts) is in `docs/2. design/`. Goals is a planned page only, and there are no liability models.

### DOM-001 — Contributions flow from the Discretionary waterfall

- **Rule:** Contributions flow from the Discretionary waterfall, never directly from account forms. The one exception: an ISA account form records the amount already paid in this tax year (`isaYearContribution`), a starting point for the allowance bar, not a recurring contribution.
- **Why:** The waterfall is the single source of what is committed to saving; a second entry point makes totals disagree.
- **Applies to:** frontend, backend
- **Enforcement:** reviewed.

### DOM-002 — A household always has at least one member

- **Rule:** Household members always exist (at minimum, the current user). Never branch on an "empty household".
- **Why:** The branch is dead code that hides real states and invites bugs in the one that never happens.
- **Applies to:** frontend, backend
- **Enforcement:** reviewed.

### DOM-003 — `formatCurrency` is given the `showPence` setting

- **Rule:** `formatCurrency` requires the `showPence` setting. Verify the prop is threaded through to every sub-component that calls it.
- **Why:** A sub-component that drops the prop shows pence the user turned off.
- **Applies to:** frontend
- **Enforcement:** reviewed.

### DOM-004 — Money is rounded once, with `toGBP`, at a calculation's output

- **Rule:** Round money with `toGBP` from `@finplan/shared`, once, at a calculation's output (as cashflow and snapshots do). Do not add ad-hoc `Math.round` or `toFixed` rounding.
- **Why:** Rounding at each step accumulates error and makes two views of the same figure disagree by a penny.
- **Applies to:** frontend, backend
- **Enforcement:** reviewed.

### DOM-005 — Day-based backend calculations use UTC calendar days

- **Rule:** Day-based backend calculations use UTC calendar days (cashflow `utcDay`, snapshot `utcDateKey`).
- **Why:** Server-local time shifts a day at a daylight-saving boundary and differs between machines.
- **Applies to:** backend
- **Enforcement:** reviewed.
