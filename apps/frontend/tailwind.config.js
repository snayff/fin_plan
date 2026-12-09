/** @type {import('tailwindcss').Config} */
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const tailwindAnimate = require("tailwindcss-animate");

/*
 * Colour tokens in src/index.css are channel-only (`H S% L%`), so an opacity
 * modifier composes into valid CSS: `bg-primary/20` → hsl(var(--primary) / 0.2).
 */
const channel = (name) => `hsl(var(--${name}) / <alpha-value>)`;

/*
 * Tokens whose design default is translucent (foreground at 0.92, muted text at
 * 0.55, …) keep that alpha in a sibling `--<name>-alpha` variable. Unmodified
 * utilities (`text-foreground`) use it; a modifier (`text-foreground/60`)
 * replaces it with an absolute alpha. Tailwind passes `opacityValue` only when
 * a modifier is present, because the legacy `*-opacity-*` plugins are disabled
 * below.
 */
const withDefaultAlpha =
  (name) =>
  ({ opacityValue }) =>
    `hsl(var(--${name}) / ${opacityValue ?? `var(--${name}-alpha)`})`;

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  /*
   * The legacy `text-opacity-*`-style utilities are unused (opacity modifiers
   * replace them). With them enabled, Tailwind would pass
   * `var(--tw-text-opacity)` (= 1) as the alpha of every unmodified colour
   * utility, overriding the default alphas above.
   */
  corePlugins: {
    textOpacity: false,
    backgroundOpacity: false,
    borderOpacity: false,
    divideOpacity: false,
    placeholderOpacity: false,
    ringOpacity: false,
  },
  theme: {
    extend: {
      /*
       * Off-scale steps used in source. Anything not in Tailwind's default
       * scale (multiples of 5) silently generates no CSS, so add steps here;
       * src/design-system.test.tsx fails on any step used but not defined.
       */
      opacity: {
        4: "0.04",
        8: "0.08",
        12: "0.12",
        14: "0.14",
      },
      colors: {
        border: channel("border"),
        input: channel("input"),
        ring: channel("ring"),
        background: channel("background"),
        foreground: withDefaultAlpha("foreground"),
        primary: {
          DEFAULT: channel("primary"),
          foreground: channel("primary-foreground"),
          hover: channel("primary-hover"),
          subtle: channel("primary-subtle"),
        },
        secondary: {
          DEFAULT: channel("secondary"),
          foreground: withDefaultAlpha("secondary-foreground"),
        },
        destructive: {
          DEFAULT: channel("destructive"),
          foreground: channel("destructive-foreground"),
          subtle: channel("destructive-subtle"),
        },
        muted: {
          DEFAULT: channel("muted"),
          foreground: withDefaultAlpha("muted-foreground"),
        },
        accent: {
          DEFAULT: channel("accent"),
          foreground: withDefaultAlpha("accent-foreground"),
        },
        popover: {
          DEFAULT: channel("popover"),
          foreground: withDefaultAlpha("popover-foreground"),
        },
        card: {
          DEFAULT: channel("card"),
          foreground: withDefaultAlpha("card-foreground"),
        },
        // Status — non-judgemental
        success: {
          DEFAULT: channel("success"),
          foreground: channel("success-foreground"),
        },
        // Attention — amber (the only "noteworthy" signal)
        attention: {
          DEFAULT: channel("attention"),
          bg: withDefaultAlpha("attention-bg"),
          border: withDefaultAlpha("attention-border"),
        },
        // Page accent — soft violet for non-tier pages
        "page-accent": channel("page-accent"),
        // Surfaces
        "surface-elevated": {
          DEFAULT: channel("surface-elevated"),
          border: channel("surface-elevated-border"),
        },
        "surface-overlay": {
          DEFAULT: channel("surface-overlay"),
          border: channel("surface-overlay-border"),
        },
        // Text hierarchy
        text: {
          secondary: withDefaultAlpha("text-secondary"),
          tertiary: withDefaultAlpha("text-tertiary"),
          muted: withDefaultAlpha("text-muted"),
        },
        // Chart series colours — charts read them through src/config/chartColours.ts
        chart: {
          1: channel("chart-1"),
          2: channel("chart-2"),
          3: channel("chart-3"),
          4: channel("chart-4"),
          5: channel("chart-5"),
          6: channel("chart-6"),
          7: channel("chart-7"),
        },
        // Dimming layer behind modal dialogs and sheets
        scrim: channel("scrim"),
        // Waterfall tier colours — semantically protected
        tier: {
          income: channel("tier-income"),
          "income-subtle": channel("tier-income-subtle"),
          surplus: channel("tier-surplus"),
          "surplus-subtle": channel("tier-surplus-subtle"),
          committed: channel("tier-committed"),
          "committed-subtle": channel("tier-committed-subtle"),
          discretionary: channel("tier-discretionary"),
          "discretionary-subtle": channel("tier-discretionary-subtle"),
        },
      },
      /*
       * Size tokens for repeated one-off sizes: `dot` (status dots),
       * `indent` (expanded rows and inline forms, aligned under the item
       * name) and `panel` (the two-panel layout's left column).
       */
      spacing: {
        dot: "5px",
        indent: "30px",
        panel: "360px",
      },
      borderRadius: {
        none: "0",
        sm: "calc(var(--radius) - 4px)",
        md: "calc(var(--radius) - 2px)",
        lg: "var(--radius)",
        xl: "1rem",
        "2xl": "1.5rem",
        full: "9999px",
      },
      zIndex: {
        base: "0",
        sticky: "10",
        banner: "20",
        dropdown: "30",
        "modal-overlay": "40",
        modal: "50",
        toast: "60",
        tooltip: "70",
      },
      transitionDuration: {
        fast: "150ms",
        normal: "250ms",
        slow: "350ms",
        achievement: "600ms",
      },
      boxShadow: {
        sm: "0 1px 2px 0 rgb(0 0 0 / 0.05)",
        md: "0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)",
        lg: "0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)",
        xl: "0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)",
        "2xl": "0 25px 50px -12px rgb(0 0 0 / 0.25)",
        inner: "inset 0 2px 4px 0 rgb(0 0 0 / 0.05)",
      },
      fontFamily: {
        heading: ["Outfit", "system-ui", "sans-serif"],
        body: ["Nunito Sans", "system-ui", "sans-serif"],
        numeric: ["JetBrains Mono", "Consolas", "Monaco", "monospace"],
        sans: [
          "Nunito Sans",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: ["JetBrains Mono", "Consolas", "Monaco", "Courier New", "monospace"],
      },
      letterSpacing: {
        heading: "-0.025em",
        tier: "0.09em",
      },
      lineHeight: {
        heading: "1.15",
      },
      /*
       * Type scale: these steps plus Tailwind's defaults (`text-xs` 12px,
       * `text-sm` 14px, `text-base` 16px, …). Arbitrary sizes (`text-[11px]`)
       * fail lint. The steps below set only the font size, so the line height
       * is inherited (headings 1.15, body 1.5) — unlike Tailwind's defaults,
       * which each carry their own.
       */
      fontSize: {
        "4xs": "9px",
        "3xs": "10px",
        "2xs": "11px",
        connector: "10.5px",
        ui: "13px",
        "ui-lg": "15px",
        hero: ["30px", { lineHeight: "1.15" }],
      },
    },
  },
  plugins: [tailwindAnimate],
};
