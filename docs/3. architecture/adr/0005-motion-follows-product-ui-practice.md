# 0005. Motion follows product-UI practice

- **Status:** accepted
- **Date:** 2026-12-18
- **Supersedes:** none

## Context

A review of published design-engineering guidance on interface motion found that finplan's motion standard (`docs/2. design/design-system.md` § 4.8) differed from common product-UI practice in four places: exits used `ease-in`, `ease-in-out` was banned outright, `transition-all` was used and shown in the `GhostAddButton` pattern, and reduced motion switched Framer Motion animation fully off with `initial={false}`. Nothing stopped an animation growing from `scale-0`. None of this was checked, so the code drifted with the doc. The same review proposed craft constraints that might become rules: no functional text under 11px, no skipped heading levels, and no hover state that shifts layout. This ADR builds on ADR 0001, which set up the rulebook and its enforcement values.

## Decision

1. **Exits ease out.** Entrances and exits both use ease-out; an exit is equal to or shorter than its entrance. Rejected: keeping `ease-in` on exits. It starts slowly, so a dismissed toast or closing modal seems to lag.
2. **One ease-in-out curve, for on-screen movement.** `ease-in-out-cubic`, `cubic-bezier(0.65, 0, 0.35, 1)`, is used for an element that moves while it stays on screen; today that is the `LeftNavButton` indicator. Rejected: the stronger `ease-in-out-quart` (`cubic-bezier(0.77, 0, 0.175, 1)`), whose long slow start reads as hesitation at 150–250ms in a calm interface. Also rejected: keeping the ban, which leaves on-screen movement with ease-out, starting abruptly and stopping softly.
3. **Reduced motion keeps opacity and drops movement and scale.** One app-wide setting, `MotionConfig reducedMotion="user"` at the root, does this for Framer Motion, and components no longer pass `initial={false}` for reduced motion. Rejected: motion fully off, which removes the cue that something changed. Also rejected: a reduced-motion branch in each component, because several Framer Motion components had none and a new one would have to remember. The CSS reduced-motion reset in `src/index.css`, which also cuts CSS opacity fades, is left as it is for now.
4. **No `transition-all`.** Transitions name the properties that change. Rejected: allowing it with a duration limit. It still animates layout properties by accident and costs more to run.
5. **No animating from `scale-0`.** A scaled entrance starts at about 0.95 with opacity. Rejected: allowing `scale-0` for small elements such as badges, which still appear to come from nothing.
6. **Vendored shadcn primitives are exempt from the motion checks by file name.** Rejected: exempting all of `src/components/ui/`, which also holds components we own (`Modal`, `ConfirmDialog`, `GhostedListEmpty`) and would exempt them silently.
7. **Craft constraints not adopted:**
   - **Functional text under 11px.** Arbitrary sizes such as `text-[10px]` already fail `finplan/design-tokens`. The type scale (`design-system.md` § 1.3) defines 9px, 10px and 10.5px steps for tags, chart labels and the waterfall connectors, with about 40 uses. A rule would contradict the design doc and change layout in all those places.
   - **Skipped heading levels.** Heading levels come from components (`PageHeader`, `RightPanelHeader`) composed across files, so source text cannot show the rendered order, and `eslint-plugin-jsx-a11y` has no heading-order rule. The reliable check is axe's `heading-order` on a rendered page. It is a moderate-impact rule, and `e2e/support/axe.ts` fails only on serious and critical ones.
   - **Hover that shifts layout.** Whether a `hover:` class moves anything depends on the base styles (`hover:border-2` shifts nothing if the border is already 2px), so a source pattern either misses cases or flags correct code. A layout-shift measurement in the browser would be needed.

## Consequences

Rule UI-008 records the checkable parts. ESLint blocks the banned classes, Framer Motion values and the `initial={false}` reduced-motion pattern; `design-system.test.tsx` checks `src/index.css` and the root `MotionConfig`. Still reviewed by hand: class strings outside a `className` attribute, reduced-motion branches written another way, and ease-in shaped `cubic-bezier()` curves. Under reduced motion, Framer Motion fades now run where they were skipped, so the e2e accessibility check relies on its stabilising style to pin opacity. The CSS reset still removes CSS opacity fades under reduced motion; changing it is separate work. Further craft rules would need a rendered-page check (axe or layout-shift measurement) rather than lint.
