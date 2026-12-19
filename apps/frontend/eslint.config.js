import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import jsxA11y from "eslint-plugin-jsx-a11y";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import tailwindConfig from "./tailwind.config.js";

// jsx-a11y rules land as `warn` (see mobile-accessibility plan Phase 1).
// Escalate individual rules to `error` as their violations are resolved.
//
// `label-has-for` is deprecated (HTML4-era rule, superseded by
// `label-has-associated-control` which is more accurate for modern React).
// Turning it off entirely so it doesn't double-count violations.
const jsxA11yWarnRules = Object.fromEntries(
  Object.keys(jsxA11y.configs.recommended.rules).map((rule) => [rule, "warn"])
);
jsxA11yWarnRules["jsx-a11y/label-has-for"] = "off";
// All autoFocus usages in this codebase are inside modals/dialogs/popovers
// where focus-on-open is the correct a11y behaviour per WCAG focus management.
// The rule is otherwise overly conservative for our context.
jsxA11yWarnRules["jsx-a11y/no-autofocus"] = "off";

/**
 * Design-system drift prevention.
 *
 * Four families of rules:
 *  - className colour/border/layout primitives (hex, rgb(a), border-dashed, min-h-screen, min-h-0).
 *  - motion (UI-008): no `transition-all`, `scale-0` or `ease-in` classes, no Framer Motion
 *    `scale: 0` or `ease: "easeIn"`, and no switching Framer Motion off for reduced motion.
 *    Vendored shadcn primitives (VENDORED_UI_FILES) keep their upstream motion classes.
 *  - colour literals in JSX colour-bearing props (`style`, `stroke`, `fill`, `color`, `stopColor`) —
 *    these catch hardcoded colours that bypass className entirely. Charts take their colours from
 *    src/config/chartColours.ts, so no file is exempt.
 *  - finplan/design-tokens (below): colour classes must be palette tokens and text sizes must
 *    come from the type scale.
 *
 * PAGE_LAYOUT_EXEMPT_FILES turn off ONLY the min-h-screen selectors (full-screen / auth pages).
 * Colour + border-dashed rules stay ACTIVE on those pages.
 *
 * PAGE_LAYOUT_EXEMPT_FILES must stay in sync with EXEMPT_PAGES in src/design-system.test.tsx
 * (the test asserts this alignment).
 * Source of truth: docs/2. design/design-system.md § 3.1 and § 4.8, and the UI rules (UI-001 to UI-008).
 */
const BORDER_DASHED_MSG =
  "border-dashed is banned (design-system.md — solid borders only). Documented exceptions: SnapshotDot (auto/manual distinction), CashflowYearBar (today marker).";
const HEX_IN_CLASSNAME_MSG =
  "No hex colors in className. Use Tailwind design tokens (bg-background, text-foreground, tier-*, page-accent).";
const RGBA_IN_CLASSNAME_MSG =
  "No rgb/rgba in className. Use Tailwind token with opacity modifier (e.g. text-foreground/60) or bg-surface-overlay.";
const MIN_H_SCREEN_MSG =
  "Pages must use h-full, not min-h-screen (design-system.md § 3.1 — height-constraint chain).";
const MIN_H_0_MSG =
  "flex-1 overflow-y-auto on a page-level container must include min-h-0 or the scrollbar will not activate (design-system.md § 3.1).";
const TRANSITION_ALL_MSG =
  "transition-all is banned (UI-008): transition only the properties that change, e.g. transition-colors, transition-opacity, transition-[opacity,transform].";
const SCALE_0_MSG =
  "Never animate from scale 0 (UI-008): start at about 0.95 with opacity 0 (design-system.md § 4.8).";
const EASE_IN_MSG =
  "ease-in easing is banned on UI (UI-008): entrances and exits use ease-out, on-screen movement uses ease-in-out (design-system.md § 4.8).";
const REDUCED_MOTION_OFF_MSG =
  'Reduced motion keeps a gentle opacity fade (UI-008): don\'t switch Framer Motion off with initial={false}. MotionConfig reducedMotion="user" in main.tsx already drops movement and scale.';
const COLOUR_ATTR_MSG =
  "No hex/rgb(a) colour literals in style/stroke/fill/color/stopColor props. Use Tailwind tokens or hsl(var(--token)) (design-system.md § 1.2).";

// Colour-bearing JSX props beyond className: catch hardcoded colours in `style={{ ... }}`
// object literals and in string-valued SVG/chart colour props.
const COLOUR_PROP_NAMES = ["stroke", "fill", "color", "backgroundColor", "background", "stopColor"];
const colourLiteralRules = [
  // style={{ ...: "#abc" }} / style={{ ...: "rgba(...)" }}
  {
    selector: "JSXAttribute[name.name='style'] Property > Literal[value=/#[0-9a-fA-F]{3,8}\\b/]",
    message: COLOUR_ATTR_MSG,
  },
  {
    selector: "JSXAttribute[name.name='style'] Property > Literal[value=/rgba?\\s*\\(/]",
    message: COLOUR_ATTR_MSG,
  },
  {
    selector:
      "JSXAttribute[name.name='style'] Property > TemplateElement[value.raw=/#[0-9a-fA-F]{3,8}\\b/]",
    message: COLOUR_ATTR_MSG,
  },
  {
    selector:
      "JSXAttribute[name.name='style'] Property > TemplateElement[value.raw=/rgba?\\s*\\(/]",
    message: COLOUR_ATTR_MSG,
  },
  // stroke="#abc" / fill="rgba(...)" / color={`...#abc...`} etc.
  ...COLOUR_PROP_NAMES.flatMap((prop) => [
    {
      selector: `JSXAttribute[name.name='${prop}'] Literal[value=/#[0-9a-fA-F]{3,8}\\b/]`,
      message: COLOUR_ATTR_MSG,
    },
    {
      selector: `JSXAttribute[name.name='${prop}'] Literal[value=/rgba?\\s*\\(/]`,
      message: COLOUR_ATTR_MSG,
    },
    {
      selector: `JSXAttribute[name.name='${prop}'] TemplateElement[value.raw=/#[0-9a-fA-F]{3,8}\\b/]`,
      message: COLOUR_ATTR_MSG,
    },
    {
      selector: `JSXAttribute[name.name='${prop}'] TemplateElement[value.raw=/rgba?\\s*\\(/]`,
      message: COLOUR_ATTR_MSG,
    },
  ]),
];

// --- className colour / border-dashed rules (apply to all component + page files) ---
const classNameColourRules = [
  {
    selector: "JSXAttribute[name.name='className'] Literal[value=/(^|\\s)border-dashed(\\s|$)/]",
    message: BORDER_DASHED_MSG,
  },
  {
    selector:
      "JSXAttribute[name.name='className'] TemplateElement[value.raw=/(^|\\s)border-dashed(\\s|$)/]",
    message: BORDER_DASHED_MSG,
  },
  {
    selector: "JSXAttribute[name.name='className'] Literal[value=/#[0-9a-fA-F]{3,8}\\b/]",
    message: HEX_IN_CLASSNAME_MSG,
  },
  {
    selector:
      "JSXAttribute[name.name='className'] TemplateElement[value.raw=/#[0-9a-fA-F]{3,8}\\b/]",
    message: HEX_IN_CLASSNAME_MSG,
  },
  {
    selector: "JSXAttribute[name.name='className'] Literal[value=/rgba?\\s*\\(/]",
    message: RGBA_IN_CLASSNAME_MSG,
  },
  {
    selector: "JSXAttribute[name.name='className'] TemplateElement[value.raw=/rgba?\\s*\\(/]",
    message: RGBA_IN_CLASSNAME_MSG,
  },
];

// --- page-only layout rules ---
const minHScreenRules = [
  {
    selector: "JSXAttribute[name.name='className'] Literal[value=/(^|\\s)min-h-screen(\\s|$)/]",
    message: MIN_H_SCREEN_MSG,
  },
  {
    selector:
      "JSXAttribute[name.name='className'] TemplateElement[value.raw=/(^|\\s)min-h-screen(\\s|$)/]",
    message: MIN_H_SCREEN_MSG,
  },
];
const minH0Rules = [
  {
    selector:
      "JSXAttribute[name.name='className'] Literal[value=/\\bflex-1\\b/][value=/\\boverflow-y-auto\\b/][value!=/\\bmin-h-0\\b/]",
    message: MIN_H_0_MSG,
  },
  {
    selector:
      "JSXAttribute[name.name='className'] TemplateElement[value.raw=/\\bflex-1\\b/][value.raw=/\\boverflow-y-auto\\b/][value.raw!=/\\bmin-h-0\\b/]",
    message: MIN_H_0_MSG,
  },
];

// --- motion rules (UI-008) ---
// A class token, optionally behind variants (`hover:`, `data-[state=open]:`).
const classToken = (token) => `/(^|\\s|:)!?${token}(\\s|$)/`;
const motionRules = [
  ...[
    ["transition-all", TRANSITION_ALL_MSG],
    ["scale-0", SCALE_0_MSG],
    // `ease-in` only: the token must end where `ease-in-out` continues.
    ["ease-in", EASE_IN_MSG],
  ].flatMap(([token, message]) => [
    {
      selector: `JSXAttribute[name.name='className'] Literal[value=${classToken(token)}]`,
      message,
    },
    {
      selector: `JSXAttribute[name.name='className'] TemplateElement[value.raw=${classToken(token)}]`,
      message,
    },
  ]),
  // Framer Motion: `initial={{ scale: 0 }}`, variants `{ scale: 0 }`, `ease: "easeIn"`.
  { selector: "Property[key.name='scale'] > Literal.value[value=0]", message: SCALE_0_MSG },
  // Keyframes that start at 0: `scale: [0, 1]`.
  {
    selector: "Property[key.name='scale'] > ArrayExpression.value[elements.0.value=0]",
    message: SCALE_0_MSG,
  },
  { selector: "Property[key.name='ease'] > Literal.value[value='easeIn']", message: EASE_IN_MSG },
  // `initial={reduced ? false : "initial"}` switches the animation off, opacity included.
  {
    selector:
      "JSXAttribute[name.name='initial'] ConditionalExpression[test.name=/[Rr]educe/] > Literal.consequent[value=false]",
    message: REDUCED_MOTION_OFF_MSG,
  },
  // `initial={!reduced && "initial"}` is the same switch written as a logical expression.
  {
    selector:
      "JSXAttribute[name.name='initial'] LogicalExpression[operator='&&'] > UnaryExpression.left[operator='!'][argument.name=/[Rr]educe/]",
    message: REDUCED_MOTION_OFF_MSG,
  },
];

// Colour and border rules, without the motion rules.
const colourRules = [...classNameColourRules, ...colourLiteralRules];
// Full rule set for ordinary component / page files.
const componentRules = [...colourRules, ...motionRules];
const pageRules = [...componentRules, ...minHScreenRules, ...minH0Rules];

// Pages exempt from the min-h-screen / min-h-0 layout constraint only (full-screen / auth
// flows). Colour + border-dashed rules stay active. Keep in sync with EXEMPT_PAGES in
// src/design-system.test.tsx.
const PAGE_LAYOUT_EXEMPT_FILES = [
  "src/pages/WelcomePage.tsx",
  "src/pages/DesignRenewPage.tsx",
  "src/pages/FullWaterfallPage.tsx",
  "src/pages/auth/LoginPage.tsx",
  "src/pages/auth/RegisterPage.tsx",
  "src/pages/auth/AcceptInvitePage.tsx",
  "src/pages/auth/ForgotPasswordPage.tsx",
  "src/pages/auth/ResetPasswordPage.tsx",
];

// Vendored shadcn primitives keep their upstream motion classes (UI-008); colour and
// border rules stay active. Components we own in src/components/ui/ are not listed here.
const VENDORED_UI_FILES = [
  "src/components/ui/alert-dialog.tsx",
  "src/components/ui/badge.tsx",
  "src/components/ui/button.tsx",
  "src/components/ui/checkbox.tsx",
  "src/components/ui/dialog.tsx",
  "src/components/ui/input.tsx",
  "src/components/ui/label.tsx",
  "src/components/ui/select.tsx",
  "src/components/ui/sheet.tsx",
  "src/components/ui/tabs.tsx",
  "src/components/ui/tooltip.tsx",
];

/**
 * Query keys come from the factory in src/hooks/queryKeys.ts, so prefix
 * invalidation stays reliable. An array literal as a `queryKey` (or as the key
 * given to get/setQueryData) outside the factory is an error. Tests are exempt:
 * they seed caches with literal keys on purpose.
 */
const QUERY_KEY_MSG =
  "Use a key from queryKeys (src/hooks/queryKeys.ts) instead of an array literal; add the key there if it is missing.";
/**
 * Design tokens in class strings: colours must be palette tokens from
 * tailwind.config.js (`text-tier-income`, `bg-foreground/5`), never Tailwind's
 * default palette (`text-red-400`, `bg-white/10`) or a name the config does not
 * define (which silently generates no CSS). Text sizes must come from the type
 * scale, never `text-[11px]`. See design-system.md § 1.2 and § 1.3.
 *
 * Checked: string literals and template text inside a `className` attribute,
 * inside `cn()` / `clsx()` / `cva()` calls, and in object properties whose
 * key ends in `Class` / `Classes` / `ClassName` (config maps such as TIERS).
 */
function flattenColourNames(colours, prefix = "") {
  return Object.entries(colours).flatMap(([key, value]) => {
    const name = key === "DEFAULT" ? prefix.replace(/-$/, "") : `${prefix}${key}`;
    return value && typeof value === "object" && !Array.isArray(value)
      ? flattenColourNames(value, `${name}-`)
      : [name];
  });
}
const PALETTE = new Set([
  "transparent",
  "current",
  "inherit",
  ...flattenColourNames(tailwindConfig.theme.extend.colors),
]);
const FONT_SIZES = new Set([
  ...["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl", "7xl", "8xl", "9xl"],
  ...Object.keys(tailwindConfig.theme.extend.fontSize),
]);
// Utilities that take a colour, with the non-colour values each also accepts.
const COLOUR_UTILITIES = [
  [
    "text",
    (v) =>
      FONT_SIZES.has(v) ||
      /^(left|center|right|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip)$/.test(v),
  ],
  [
    "bg",
    (v) =>
      /^(fixed|local|scroll|auto|cover|contain|center|top|bottom|left|right|none|no-repeat|(left|right)-(top|bottom)|repeat(-.+)?|clip-.+|origin-.+|blend-.+|gradient-to-.+)$/.test(
        v
      ),
  ],
  [
    "border(?:-[xytrblse])?",
    (v) =>
      /^(\d+|[xytrblse](-\d+)?|solid|dashed|dotted|double|hidden|none|collapse|separate|spacing(-.+)?)$/.test(
        v
      ),
  ],
  ["divide", (v) => /^([xy](-\d+|-reverse)?|solid|dashed|dotted|double|none)$/.test(v)],
  ["ring-offset", (v) => /^\d+$/.test(v)],
  ["ring", (v) => /^(\d+|inset)$/.test(v)],
  ["outline", (v) => /^(none|solid|dashed|dotted|double|\d+|offset-\d+)$/.test(v)],
  ["(?:fill|stroke)", (v) => /^(none|\d+)$/.test(v)],
  ["(?:from|via|to)", (v) => /^\d+%$/.test(v)],
  [
    "decoration",
    (v) => /^(solid|double|dotted|dashed|wavy|auto|from-font|clone|slice|\d+)$/.test(v),
  ],
  ["(?:placeholder|caret|accent)", (v) => v === "auto"],
].map(([prefix, nonColour]) => [new RegExp(`^${prefix}-(.+)$`), nonColour]);
// Utility classes src/index.css defines itself (`.text-body-secondary`).
const CSS_UTILITIES = new Set(
  [
    ...readFileSync(new URL("./src/index.css", import.meta.url), "utf8").matchAll(
      /^\s*\.([\w-]+)\s*[{,]/gm
    ),
  ].map((m) => m[1])
);
const ARBITRARY_TEXT_SIZE = /^text-\[[\d.]+(px|r?em)\]$/;

/** Split a class string into utilities with variants (`hover:`, `data-[x]:`) removed. */
function utilitiesIn(text) {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((cls) => {
      let depth = 0;
      let start = 0;
      for (let i = 0; i < cls.length; i++) {
        if (cls[i] === "[") depth++;
        else if (cls[i] === "]") depth--;
        else if (cls[i] === ":" && depth === 0) start = i + 1;
      }
      return cls.slice(start).replace(/^!/, "").replace(/^-/, "");
    });
}

function checkUtility(utility) {
  if (CSS_UTILITIES.has(utility)) return null;
  if (ARBITRARY_TEXT_SIZE.test(utility)) return "textSize";
  for (const [pattern, nonColour] of COLOUR_UTILITIES) {
    const match = pattern.exec(utility);
    if (!match) continue;
    const value = match[1].replace(/\/(\d+|\[[^\]]+\])$/, "");
    if (value.startsWith("[") || PALETTE.has(value) || nonColour(value)) return null;
    return "palette";
  }
  return null;
}

const CLASS_FUNCTIONS = new Set(["cn", "clsx", "cva"]);
const CLASS_KEY = /(Class|Classes|ClassName)$/;
function isClassContext(node) {
  for (let n = node.parent; n; n = n.parent) {
    if (n.type === "JSXAttribute") return n.name.name === "className";
    if (n.type === "CallExpression" && CLASS_FUNCTIONS.has(n.callee.name)) return true;
    if (n.type === "Property" && n.value === node && CLASS_KEY.test(n.key.name ?? "")) return true;
    if (
      n.type === "Program" ||
      n.type === "FunctionDeclaration" ||
      n.type === "ArrowFunctionExpression" ||
      n.type === "FunctionExpression"
    )
      return false;
  }
  return false;
}

const designTokensRule = {
  meta: {
    type: "problem",
    messages: {
      palette:
        "`{{utility}}` is not a palette token. Use a colour from tailwind.config.js (design-system.md § 1.2); Tailwind's default palette and undefined names are not allowed.",
      textSize:
        "`{{utility}}` is an arbitrary text size. Use the type scale (text-4xs … text-ui-lg, or a Tailwind default) — design-system.md § 1.3.",
    },
    schema: [],
  },
  create(context) {
    const check = (node, text) => {
      if (typeof text !== "string" || !isClassContext(node)) return;
      for (const utility of utilitiesIn(text)) {
        const problem = checkUtility(utility);
        if (problem) context.report({ node, messageId: problem, data: { utility } });
      }
    };
    return {
      Literal: (node) => check(node, node.value),
      TemplateElement: (node) => check(node, node.value.cooked),
    };
  },
};

const finplanPlugin = {
  rules: {
    "design-tokens": designTokensRule,
    "query-keys-from-factory": {
      meta: { type: "problem", messages: { literal: QUERY_KEY_MSG }, schema: [] },
      create(context) {
        const report = (node) => context.report({ node, messageId: "literal" });
        return {
          "Property[key.name='queryKey'] > ArrayExpression": report,
          "CallExpression[callee.property.name=/^(get|set)QueryData$/] > ArrayExpression:first-child":
            report,
        };
      },
    },
  },
};

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
      "jsx-a11y": jsxA11y,
      finplan: finplanPlugin,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "finplan/query-keys-from-factory": "error",
      "finplan/design-tokens": "error",
      ...jsxA11yWarnRules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
  {
    files: ["src/**/*.tsx"],
    rules: {
      "no-restricted-syntax": ["error", ...componentRules],
    },
  },
  {
    files: ["src/pages/**/*.tsx"],
    rules: {
      "no-restricted-syntax": ["error", ...pageRules],
    },
  },
  // Documented colour exceptions: SnapshotDot (border-dashed auto/manual distinction +
  // focus-ring rgba shadow) and CashflowYearBar (border-dashed today marker). The motion
  // rules stay active.
  {
    files: [
      "src/components/overview/SnapshotDot.tsx",
      "src/components/forecast/cashflow/CashflowYearBar.tsx",
    ],
    rules: { "no-restricted-syntax": ["error", ...motionRules] },
  },
  // Vendored shadcn primitives: drop ONLY the motion rules.
  {
    files: VENDORED_UI_FILES,
    rules: { "no-restricted-syntax": ["error", ...colourRules] },
  },
  // Layout-exempt pages: drop ONLY the min-h-screen / min-h-0 selectors. className colour,
  // border-dashed AND the style/stroke/fill colour-literal rules stay active here.
  {
    files: PAGE_LAYOUT_EXEMPT_FILES,
    rules: {
      "no-restricted-syntax": ["error", ...componentRules],
    },
  },
  // Test files legitimately stub Fastify/Prisma/DOM internals with `any`.
  {
    files: ["src/**/*.test.ts", "src/**/*.test.tsx", "src/test/**/*.ts", "src/test/**/*.tsx"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "finplan/query-keys-from-factory": "off",
    },
  },
  {
    // Root-level CommonJS tooling config (Lighthouse CI). Linted by lint-staged
    // on commit; Node CommonJS globals and require() are expected here.
    files: ["*.cjs"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { require: "readonly", module: "writable" },
    },
    rules: {
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true },
      ],
    },
  },
  {
    ignores: ["dist/", "node_modules/"],
  }
);
