/**
 * Design-system drift prevention — structural invariants across pages.
 *
 * Source of truth: docs/2. design/design-system.md § 3.1 and the UI rules (UI-003 to UI-005).
 * Complements the ESLint rules in eslint.config.js — lint covers className primitives,
 * this file covers composition invariants (PageHeader presence, wrapper delegation,
 * right-panel add-button pattern) that AST selectors can't express reliably.
 *
 * Matching is token-order-insensitive: every className string is tokenised and compared
 * as a set, so `flex flex-col h-full` and `flex h-full flex-col` are treated identically.
 */
import { describe, it, expect } from "bun:test";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

const SRC_DIR = import.meta.dir;
const PAGES_DIR = join(SRC_DIR, "pages");
const COMPONENTS_DIR = join(SRC_DIR, "components");

/**
 * Pages exempt from the inline left-panel scroll-anatomy checks (full-screen / auth flows
 * that legitimately sit outside the TwoPanelLayout chassis).
 *
 * IMPORTANT: keep this list in sync with the `min-h-screen`-exempt page list in
 * eslint.config.js (asserted below). Colour rules (hex/rgba/border-dashed) stay ACTIVE on
 * these pages in lint — exemption here is purely for the structural left-panel asserts.
 */
const EXEMPT_PAGES = new Set<string>([
  "WelcomePage.tsx",
  "DesignRenewPage.tsx",
  "FullWaterfallPage.tsx",
  "auth/LoginPage.tsx",
  "auth/RegisterPage.tsx",
  "auth/AcceptInvitePage.tsx",
  "auth/ForgotPasswordPage.tsx",
  "auth/ResetPasswordPage.tsx",
]);

function normalise(p: string): string {
  return p.replace(/\\/g, "/");
}

function discoverPages(): string[] {
  const glob = new Glob("**/*Page.tsx");
  return Array.from(glob.scanSync(PAGES_DIR))
    .map(normalise)
    .filter((f) => !f.endsWith(".test.tsx"))
    .sort();
}

const allPages = discoverPages();
const nonExemptPages = allPages.filter((f) => !EXEMPT_PAGES.has(f));

function readPage(relPath: string): string {
  return readFileSync(join(PAGES_DIR, relPath), "utf8");
}

function readComponent(relPath: string): string {
  return readFileSync(join(COMPONENTS_DIR, relPath), "utf8");
}

/**
 * Extract every className string value from a source file, covering double-quoted,
 * single-quoted, and template-literal forms (template expressions are stripped so the
 * static class fragments around them are still tokenisable).
 */
function extractClassNameValues(source: string): string[] {
  const values: string[] = [];
  // className="..." | className='...' | className={"..."} | className={'...'} | className={`...`}
  const re = /className=\{?\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    const raw = m[1] ?? m[2] ?? m[3] ?? "";
    // Drop template-literal interpolations so the static fragments remain matchable.
    values.push(raw.replace(/\$\{[^}]*\}/g, " "));
  }
  return values;
}

function tokenSet(value: string): Set<string> {
  return new Set(value.split(/\s+/).filter(Boolean));
}

/** True if any single className value in the source contains ALL the required tokens. */
function hasClassNameWithAll(source: string, required: string[]): boolean {
  return extractClassNameValues(source).some((value) => {
    const tokens = tokenSet(value);
    return required.every((t) => tokens.has(t));
  });
}

/** Index of the className value (in source) that contains all required tokens, or -1. */
function indexOfClassNameWithAll(source: string, required: string[]): number {
  const re = /className=\{?\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    const raw = (m[1] ?? m[2] ?? m[3] ?? "").replace(/\$\{[^}]*\}/g, " ");
    const tokens = tokenSet(raw);
    if (required.every((t) => tokens.has(t))) return m.index;
  }
  return -1;
}

// Broadened regexes: match the banned token inside double-quoted, single-quoted, and
// template-literal className strings (the old version only checked double quotes).
const MIN_H_SCREEN_RE = /className=\{?\s*(?:"|'|`)[^"'`]*\bmin-h-screen\b/;
const BORDER_DASHED_RE = /className=\{?\s*(?:"|'|`)[^"'`]*\bborder-dashed\b/;

const LEFT_WRAPPER_CLASSES = ["flex", "flex-col", "h-full"];
const SCROLL_REGION_CLASSES = ["flex-1", "overflow-y-auto"];

/**
 * Resolve the source of any delegated left-panel component a page references.
 * A page either defines its left panel inline, or passes `left={<XxxLeftPanel .../>}` /
 * `left={<XxxLeftAside .../>}`. We follow those references (by component basename, resolved
 * against the components tree) so their scroll anatomy is validated too.
 */
function componentPathByBasename(basename: string): string | null {
  const glob = new Glob(`**/${basename}.tsx`);
  const hits = Array.from(glob.scanSync(COMPONENTS_DIR)).map(normalise);
  return hits.length === 1 ? join(COMPONENTS_DIR, hits[0]!) : null;
}

function delegatedLeftPanelSources(pageSource: string): string[] {
  // Identifiers ending in LeftPanel / LeftAside that are actually rendered as JSX.
  const refs = new Set<string>();
  const re = /<([A-Z][A-Za-z0-9]*(?:LeftPanel|LeftAside))\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(pageSource)) !== null) refs.add(m[1]!);
  const sources: string[] = [];
  for (const ref of refs) {
    const path = componentPathByBasename(ref);
    if (path && existsSync(path)) sources.push(readFileSync(path, "utf8"));
  }
  return sources;
}

/**
 * A page satisfies the left-panel scroll anatomy if the wrapper + scroll region appear
 * either in the page itself or in a delegated left-panel component it renders.
 */
function leftPanelSourcesFor(relPath: string): { label: string; source: string }[] {
  const pageSource = readPage(relPath);
  const sources = [{ label: relPath, source: pageSource }];
  for (const [i, s] of delegatedLeftPanelSources(pageSource).entries()) {
    sources.push({ label: `${relPath} → delegated[${i}]`, source: s });
  }
  return sources;
}

describe("design system — page invariants", () => {
  it("discovered at least 5 non-exempt pages (sanity check)", () => {
    expect(nonExemptPages.length).toBeGreaterThanOrEqual(5);
  });

  it("EXEMPT_PAGES stays in sync with PAGE_LAYOUT_EXEMPT_FILES in eslint.config.js", () => {
    const eslintConfig = readFileSync(join(SRC_DIR, "..", "eslint.config.js"), "utf8");
    const block = eslintConfig.match(/const PAGE_LAYOUT_EXEMPT_FILES\s*=\s*\[([\s\S]*?)\]/);
    expect(block).not.toBeNull();
    const eslintPages = Array.from(block![1]!.matchAll(/"src\/pages\/([^"]+)"/g))
      .map((m) => m[1]!)
      .sort();
    expect(eslintPages).toEqual(Array.from(EXEMPT_PAGES).sort());
  });

  for (const relPath of nonExemptPages) {
    describe(relPath, () => {
      const source = readPage(relPath);
      const isTierWrapper = /<TierPage\b/.test(source);
      const isSettingsWrapper =
        /<SettingsLeftPanel\b/.test(source) || /<SettingsRightPanel\b/.test(source);

      it("does not use min-h-screen or border-dashed", () => {
        expect(source).not.toMatch(MIN_H_SCREEN_RE);
        expect(source).not.toMatch(BORDER_DASHED_RE);
      });

      it("uses TwoPanelLayout directly or via TierPage / Settings wrappers", () => {
        const direct = /\bTwoPanelLayout\b/.test(source);
        expect(direct || isTierWrapper || isSettingsWrapper).toBe(true);
      });

      // TierPage / Settings wrappers delegate their scroll anatomy to shared components
      // (TierPage internals, SettingsLeftPanel) that are validated by their own tests.
      if (!isTierWrapper && !isSettingsWrapper) {
        const candidates = leftPanelSourcesFor(relPath);
        // The left-panel anatomy holder is the source that contains both the flex-col
        // wrapper AND a PageHeader (left-panel headers must use PageHeader). Requiring
        // PageHeader avoids matching a page whose only flex-col wrapper belongs to its
        // *right* panel — in that case the real left panel is a delegated component and
        // its source (which has the PageHeader) is selected instead. Pages whose layout
        // is fully driven by a non-Left* wrapper component are skipped (no holder).
        const wrapperHolder = candidates.find(
          (c) =>
            hasClassNameWithAll(c.source, LEFT_WRAPPER_CLASSES) && /<PageHeader\b/.test(c.source)
        );

        if (wrapperHolder) {
          it("left panel: PageHeader, then a flex-1 overflow-y-auto min-h-0 scroll region", () => {
            // PageHeader + scroll region must live in the same source as the wrapper.
            const { source: held } = wrapperHolder;
            expect(held).toMatch(/<PageHeader\b/);
            expect(hasClassNameWithAll(held, SCROLL_REGION_CLASSES)).toBe(true);
            // min-h-0 on the scroll region for scroll containment.
            expect(hasClassNameWithAll(held, [...SCROLL_REGION_CLASSES, "min-h-0"])).toBe(true);
            // PageHeader appears before the scroll region.
            const headerIdx = held.search(/<PageHeader\b/);
            expect(headerIdx).toBeGreaterThanOrEqual(0);
            expect(indexOfClassNameWithAll(held, SCROLL_REGION_CLASSES)).toBeGreaterThan(headerIdx);
          });
        }
      }
    });
  }
});

/**
 * Right-panel "add" affordances must use GhostAddButton. The curated container list is
 * derived by glob rather than hardcoded, so a new *ItemArea / *Panel container with an
 * add affordance is automatically held to the rule.
 */
function discoverRightPanelContainers(): string[] {
  const patterns = ["**/*ItemArea.tsx", "**/*Panel.tsx"];
  const found = new Set<string>();
  for (const pattern of patterns) {
    const glob = new Glob(pattern);
    for (const f of glob.scanSync(COMPONENTS_DIR)) {
      const rel = normalise(f);
      if (rel.endsWith(".test.tsx")) continue;
      found.add(rel);
    }
  }
  return Array.from(found).sort();
}

const ADD_AFFORDANCE_RE =
  /\binitialIsAdding\b|\bonAddClick\b|\bsetIsAddingItem\b|\bsetIsAdding\b|\bisAddingItem\b/;

describe("design system — right-panel add buttons use GhostAddButton", () => {
  const containers = discoverRightPanelContainers();

  it("discovered right-panel containers (sanity check)", () => {
    expect(containers.length).toBeGreaterThanOrEqual(3);
  });

  for (const relPath of containers) {
    const source = readComponent(relPath);
    if (!ADD_AFFORDANCE_RE.test(source)) continue;
    it(`${relPath}: header add-affordance uses GhostAddButton`, () => {
      expect(source).toMatch(/\bGhostAddButton\b/);
    });
  }
});

/**
 * Left-panel nav buttons use the shared LeftNavButton, so the selected-state
 * indicator and focus ring live in one place. A hand-rolled copy shows up as
 * the indicator's `border-l-2 … rounded-r-sm` pair outside that component.
 */
describe("design system — left-panel nav buttons use LeftNavButton", () => {
  const SHARED = "common/LeftNavButton.tsx";
  const files = Array.from(new Glob("**/*.tsx").scanSync(COMPONENTS_DIR))
    .map(normalise)
    .filter((f) => !f.endsWith(".test.tsx") && !f.startsWith("design/"));

  it("the shared component holds the indicator pattern", () => {
    expect(readComponent(SHARED)).toMatch(/border-l-2 rounded-r-sm/);
  });

  it("no other component hand-rolls the nav indicator", () => {
    const offenders = files.filter(
      (f) =>
        f !== SHARED &&
        readComponent(f)
          .split("\n")
          .some((l) => /border-l-2.*rounded-r-sm|rounded-r-sm.*border-l-2/.test(l))
    );
    expect(offenders).toEqual([]);
  });
});

/**
 * Colour tokens and opacity modifiers.
 *
 * A compiled-CSS check can't catch these defects: `hsl(var(--x) / 0.1)` is a syntactically
 * valid rule even when `--x` already carries an alpha (`H S% L% / 0.92`). The browser then
 * resolves `hsl(H S L / 0.92 / 0.1)`, finds it invalid and silently drops the declaration
 * (borders fall back to currentColor, backgrounds go transparent). So these tests assert
 * the inputs instead: channel-only tokens, an opacity scale that covers every step used,
 * and no class names assembled at runtime (Tailwind can't see them).
 */
const INDEX_CSS = readFileSync(join(SRC_DIR, "index.css"), "utf8");

function rootTokens(): Map<string, string> {
  const tokens = new Map<string, string>();
  for (const m of INDEX_CSS.matchAll(/^\s*--([a-z0-9-]+):\s*([^;]+);/gm)) {
    tokens.set(m[1]!, m[2]!.trim());
  }
  return tokens;
}

/** `H S% L%` with or without a trailing `/ alpha` — i.e. a colour token. */
const COLOUR_VALUE_RE = /^\d+(?:\.\d+)?\s+\d+(?:\.\d+)?%\s+\d+(?:\.\d+)?%/;

type ColourValue = string | ((args: { opacityValue?: string }) => string);

function flattenColours(node: unknown, prefix = ""): [string, ColourValue][] {
  if (typeof node === "string" || typeof node === "function") {
    return [[prefix, node as ColourValue]];
  }
  if (node && typeof node === "object") {
    return Object.entries(node).flatMap(([k, v]) =>
      flattenColours(v, prefix ? (k === "DEFAULT" ? prefix : `${prefix}-${k}`) : k)
    );
  }
  return [];
}

function renderColour(value: ColourValue, opacityValue?: string): string {
  if (typeof value === "function") return value(opacityValue === undefined ? {} : { opacityValue });
  return value.replace(/<alpha-value>/g, opacityValue ?? "1");
}

function walkSource(exts: string[]): { rel: string; source: string }[] {
  const glob = new Glob(`**/*.{${exts.join(",")}}`);
  return Array.from(glob.scanSync(SRC_DIR))
    .map(normalise)
    .filter((f) => !/\.test\.tsx?$/.test(f) && !f.startsWith("test/"))
    .map((rel) => ({ rel, source: readFileSync(join(SRC_DIR, rel), "utf8") }));
}

// Utilities that accept a colour (or an opacity) and therefore an `/N` modifier.
const OPACITY_STEP_RE =
  /(?<![\w-])(?:[a-z0-9-]+:)*(?:bg|text|border(?:-[trblxyse])?|divide|ring(?:-offset)?|outline|fill|stroke|from|via|to|shadow|decoration|placeholder|caret|accent)-[a-z][a-z0-9-]*\/(\d+)(?![\w.[/])|(?<![\w-])(?:[a-z0-9-]+:)*opacity-(\d+)(?![\w.[/])/g;

describe("design system — colour tokens and opacity", async () => {
  const resolveConfig = (await import("tailwindcss/resolveConfig")).default;
  const userConfig = (await import(join(SRC_DIR, "..", "tailwind.config.js"))).default;
  const theme = resolveConfig(userConfig).theme as unknown as {
    colors: Record<string, unknown>;
    opacity: Record<string, string>;
  };
  const tokens = rootTokens();
  const colourTokens = Array.from(tokens).filter(([, v]) => COLOUR_VALUE_RE.test(v));
  const tokenColours = flattenColours(userConfig.theme.extend.colors);

  it("found colour tokens and Tailwind token colours (sanity check)", () => {
    expect(colourTokens.length).toBeGreaterThanOrEqual(20);
    expect(tokenColours.length).toBeGreaterThanOrEqual(20);
  });

  it("colour tokens in index.css are channel-only (no baked-in alpha)", () => {
    const withAlpha = colourTokens
      .filter(([, v]) => v.includes("/"))
      .map(([k, v]) => `--${k}: ${v}`);
    expect(withAlpha).toEqual([]);
  });

  it("every --<token>-alpha default is a 0–1 number paired with a colour token", () => {
    const bad = Array.from(tokens)
      .filter(([k]) => k.endsWith("-alpha"))
      .filter(([k, v]) => {
        const n = Number(v);
        const base = tokens.get(k.slice(0, -"-alpha".length));
        return !(n >= 0 && n <= 1) || base === undefined || !COLOUR_VALUE_RE.test(base);
      })
      .map(([k]) => k);
    expect(bad).toEqual([]);
  });

  for (const [name, value] of tokenColours) {
    const varName = renderColour(value).match(/var\(--([a-z0-9-]+)\)/)?.[1];
    if (!varName) continue;
    describe(`colour "${name}" (--${varName})`, () => {
      it("references a token defined in index.css", () => {
        expect(tokens.has(varName)).toBe(true);
      });

      it("composes an opacity modifier into a single valid alpha", () => {
        expect(renderColour(value, "0.1")).toBe(`hsl(var(--${varName}) / 0.1)`);
      });

      it("keeps the token's default alpha when no modifier is given", () => {
        const expected = tokens.has(`${varName}-alpha`)
          ? `hsl(var(--${varName}) / var(--${varName}-alpha))`
          : `hsl(var(--${varName}) / 1)`;
        expect(renderColour(value)).toBe(expected);
      });
    });
  }

  it("inline hsl(var(--token)) uses apply the token's default alpha", () => {
    const alphaTokens = Array.from(tokens.keys())
      .filter((k) => k.endsWith("-alpha"))
      .map((k) => k.slice(0, -"-alpha".length));
    const offenders: string[] = [];
    for (const { rel, source } of walkSource(["ts", "tsx", "css"])) {
      for (const t of alphaTokens) {
        if (source.includes(`hsl(var(--${t}))`)) offenders.push(`${rel}: hsl(var(--${t}))`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("every opacity step used in source exists in the Tailwind opacity scale", () => {
    const scale = new Set(Object.keys(theme.opacity));
    const missing = new Set<string>();
    for (const { rel, source } of walkSource(["ts", "tsx"])) {
      for (const m of source.matchAll(OPACITY_STEP_RE)) {
        const step = m[1] ?? m[2]!;
        if (!scale.has(step)) missing.add(`${rel}: ${m[0].trim()}`);
      }
    }
    expect(Array.from(missing)).toEqual([]);
  });

  // Below /50, foreground-family text drops under WCAG AA 4.5:1 on our surfaces. Use
  // text-text-tertiary (0.55) for helper/metadata text instead. Exempt: placeholders,
  // disabled states (AA-exempt) and /0 (intentionally invisible until hover).
  it("foreground-family text stays at or above the AA floor (/50)", () => {
    const TEXT_STEP_RE =
      /(?<![\w/-])((?:[a-z0-9-]+:)*)text-(?:foreground|muted-foreground|card-foreground|popover-foreground|text-[a-z]+)\/(\d+)(?![\w.[/])/g;
    const offenders: string[] = [];
    for (const { rel, source } of walkSource(["ts", "tsx"])) {
      for (const [i, line] of source.split("\n").entries()) {
        if (/cursor-not-allowed|\bdisabled:/.test(line)) continue;
        for (const m of line.matchAll(TEXT_STEP_RE)) {
          const step = Number(m[2]);
          if (step === 0 || step >= 50 || m[1]!.includes("placeholder:")) continue;
          offenders.push(`${rel}:${i + 1}: ${m[0]}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("no opacity modifier is appended to a runtime value (Tailwind can't see it)", () => {
    const offenders: string[] = [];
    for (const { rel, source } of walkSource(["ts", "tsx"])) {
      for (const m of source.matchAll(/\$\{[^}]*\}\/\d+/g)) offenders.push(`${rel}: ${m[0]}`);
    }
    expect(offenders).toEqual([]);
  });
});

// UI-008. The className side (transition-all, scale-0, ease-in) is in eslint.config.js;
// these cover what lint can't see: the stylesheet and the app-wide reduced-motion setting.
describe("design system — motion (UI-008)", () => {
  const indexCss = readFileSync(join(SRC_DIR, "index.css"), "utf8");
  // Comments are blanked line for line, so reported line numbers stay true.
  const cssLines = indexCss
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "))
    .split("\n");
  // Decorative animations whose motion imitates a physical fall, named by keyframes.
  const DECORATIVE_KEYFRAMES = ["confetti-fall"];

  it("index.css uses no ease-in easing on UI (ease-in-out is allowed)", () => {
    const offenders = cssLines
      .map((line, i) => ({ line, n: i + 1 }))
      .filter(({ line }) => /(?<![\w-])ease-in(?![\w-])/.test(line))
      .filter(({ line }) => !DECORATIVE_KEYFRAMES.some((name) => line.includes(name)))
      .map(({ line, n }) => `index.css:${n}: ${line.trim()}`);
    expect(offenders).toEqual([]);
  });

  it("index.css transitions name their properties, never `all`", () => {
    const offenders = cssLines
      .map((line, i) => ({ line, n: i + 1 }))
      .filter(({ line }) => /\btransition(-property)?\s*:\s*all\b/.test(line))
      .map(({ line, n }) => `index.css:${n}: ${line.trim()}`);
    expect(offenders).toEqual([]);
  });

  it("index.css reduced-motion reset keeps fades and drops movement", () => {
    const css = cssLines.join("\n");
    // A global duration cut would remove every fade too.
    expect(css).not.toMatch(/(animation|transition)-duration\s*:\s*0\.01ms/);
    // tailwindcss-animate's enter/exit are redefined as opacity-only under reduced
    // motion (zeroing its translate variables would slide a centred dialog).
    const reducedBlocks = css.split(/@media \(prefers-reduced-motion: reduce\)/).slice(1);
    const override = reducedBlocks.find(
      (b) => /@keyframes enter\b/.test(b) && /@keyframes exit\b/.test(b)
    );
    expect(override).toBeDefined();
    const keyframes = override!.slice(override!.indexOf("@keyframes enter")).split(/\n\}/)[0]!;
    expect(keyframes).toContain("opacity: var(--tw-enter-opacity, 1)");
    expect(keyframes).toContain("opacity: var(--tw-exit-opacity, 1)");
    expect(keyframes).not.toContain("transform");
    expect(css).not.toMatch(/--tw-(enter|exit)-translate-[xy]: 0 !important/);
  });

  it('the app root sets MotionConfig reducedMotion="user" (opacity stays, movement goes)', () => {
    const main = readFileSync(join(SRC_DIR, "main.tsx"), "utf8");
    expect(main).toMatch(/<MotionConfig\s+reducedMotion="user"\s*>/);
  });
});
