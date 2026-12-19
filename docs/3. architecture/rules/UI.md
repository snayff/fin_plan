# UI — Interface and design system

See `docs/3. architecture/rulebook.md` for the entry format and enforcement values. The patterns themselves (components, tokens, typography, panel anatomy) are in `docs/2. design/design-system.md` § 3.1 and are not restated here. Two layers catch drift: `apps/frontend/eslint.config.js` and `apps/frontend/src/design-system.test.tsx`. Add a page to `EXEMPT_PAGES` in the test only when it is legitimately special-cased (full-screen, auth).

### UI-001 — No hardcoded colours

- **Rule:** Components use Tailwind design tokens, never hex values or `rgba()`.
- **Why:** Tokens carry the theme and the contrast guarantees; a literal colour bypasses both.
- **Applies to:** frontend
- **Enforcement:** automated (ESLint blocks hex and `rgba()` in `className` strings).

### UI-002 — No dashed borders

- **Rule:** Never use `border-dashed` in component code. The design system uses solid borders or background-colour differentiation. The only two exceptions are `SnapshotDot` (auto versus manual) and `CashflowYearBar` (today marker). All add and ghost buttons follow the `GhostAddButton` pattern, with solid borders.
- **Why:** A single border language keeps the interface calm; dashes are reserved for the two places where they carry meaning.
- **Applies to:** frontend
- **Enforcement:** automated (ESLint blocks `border-dashed` in `className` strings).

### UI-003 — Every page is a `TwoPanelLayout` with the standard scroll anatomy

- **Rule:** All pages use `TwoPanelLayout`. The left panel uses `PageHeader` as its first child (never inline header markup), in a `flex flex-col h-full` container, with all scrollable content below it in `<div className="flex-1 overflow-y-auto">`. Page wrappers use `h-full`, never `min-h-screen`. Every right panel that scrolls pairs `flex-1 overflow-y-auto` with `min-h-0`.
- **Why:** Scroll containment works only if the height constraint is unbroken from the page down to the scrolling element.
- **Applies to:** frontend
- **Enforcement:** automated (ESLint blocks `min-h-screen` and a missing `min-h-0` in pages; `design-system.test.tsx` asserts `PageHeader` presence, `TwoPanelLayout` delegation and left-panel scroll anatomy).

### UI-004 — Left panels use the standard building blocks

- **Rule:** Left-panel content (nav lists, summaries, selectors) uses `px-4` horizontal padding to align with `PageHeader`. Nav buttons use `LeftNavButton` (`px-4 py-2.5`, accent indicator pattern `bg-{accent}/14 border-l-2 border-{accent} rounded-r-sm`). The footer is `border-t border-foreground/10 px-4 py-3`.
- **Why:** The panels read as one system only when their spacing and indicators match.
- **Applies to:** frontend
- **Enforcement:** reviewed.

### UI-005 — Right panels use the standard header, states and add button

- **Rule:** Right-panel headers use `RightPanelHeader` (`px-4 py-3 border-b border-foreground/5`, title in `<h2>` with `font-heading text-base font-bold text-foreground`); breadcrumb trails use `Breadcrumb`. Loading, error and empty states come from `PanelState`; confirmations go through `ConfirmDialog`, form modals through `Modal`. Add buttons use `GhostAddButton`, never custom button styles.
- **Why:** The same state looks and behaves the same everywhere, and a new page needs no new patterns.
- **Applies to:** frontend
- **Enforcement:** automated for `GhostAddButton` in curated right-panel headers (`design-system.test.tsx`); reviewed for the rest.

### UI-006 — Text styling and tooltips follow the design system

- **Rule:** Use the shared subheading utility classes, never ad-hoc text styling. Tooltip and glossary placement follows `design-system.md`; the canonical tooltip text for financial terms is `docs/2. design/definitions.md`.
- **Why:** Ad-hoc text styles multiply until nothing matches; one definition per term keeps the product consistent.
- **Applies to:** frontend
- **Enforcement:** reviewed.

### UI-007 — The product is named "finplan"

- **Rule:** The product name is always "finplan", lowercase, in user-facing copy and docs.
- **Why:** A consistent name is part of the product's voice (`docs/2. design/design-philosophy.md`).
- **Applies to:** all
- **Enforcement:** advisory.

### UI-008 — Motion eases out, names what it transitions and keeps opacity when reduced

- **Rule:** Interface motion never uses `ease-in` easing: entrances and exits ease out, and an element that moves while it stays on screen uses ease-in-out (curves in `docs/2. design/design-system.md` § 4.8). Never `transition-all`: transition only the properties that change. Never animate from `scale-0` or Framer Motion `scale: 0`; a scaled entrance starts at about 0.95 with opacity. Under reduced motion, opacity changes stay and movement and scale go: `MotionConfig reducedMotion="user"` at the app root does this for Framer Motion, and a component never switches an animation off with `initial={false}` for reduced motion. Exempt: the vendored shadcn primitives listed as `VENDORED_UI_FILES` in `apps/frontend/eslint.config.js`, and the decorative `confetti-fall` keyframes, which imitate a fall.
- **Why:** `ease-in` starts slowly, so the interface feels late to respond. `transition-all` animates properties nobody meant to animate. An element growing out of nothing reads as a glitch. Switching motion off entirely also removes the cue that something changed, which reduced-motion users still need.
- **Applies to:** frontend
- **Enforcement:** automated. ESLint `no-restricted-syntax` (`motionRules` in `apps/frontend/eslint.config.js`) blocks `transition-all`, `scale-0` (also `!scale-0`) and `ease-in` in `className` strings, Framer Motion `scale: 0`, `scale: [0, …]` and `ease: "easeIn"`, and `initial={<…reduce…> ? false : …}` or `initial={!<…reduce…> && …}`. `apps/frontend/src/design-system.test.tsx` ("motion (UI-008)") fails on `ease-in` or `transition: all` in `apps/frontend/src/index.css`, on a reduced-motion reset there that cuts every duration or leaves tailwindcss-animate movement in, and on a missing root `MotionConfig reducedMotion="user"`. `apps/frontend/src/utils/motion.behaviour.test.tsx` shows a fade still running under reduced motion while movement has jumped. Reviewed, not checked: class strings outside a `className` attribute (`cva()` bases, `*Class` config maps), reduced-motion branches written another way, and ease-in shaped `cubic-bezier()` curves.
- **Origin:** ADR 0005.

### UI-009 — Money amounts are never truncated

- **Rule:** A money amount is shown whole: never cut with an ellipsis, clipped by its container or reduced to fewer digits to fit. A column or card that holds amounts is sized, or wraps, so the largest amount the data allows fits.
- **Why:** A truncated amount is a wrong amount that looks right, and in a finance product that is worse than a broken layout.
- **Applies to:** frontend
- **Origin:** ADR 0004.
- **Enforcement:** reviewed (`verify-implementation` checks amounts against worst-case values).
