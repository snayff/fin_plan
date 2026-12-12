// Tokens are read from their sources — TIERS (src/config/tiers.ts), chartColours
// (src/config/chartColours.ts) and the CSS variables in src/index.css — and every
// value shown is computed by the browser, so this page cannot drift from them.
import type { ReactNode, RefObject } from "react";
import { ITEM_TIERS, TIER_ORDER, TIERS } from "@/config/tiers";
import { chartColours, tierShades } from "@/config/chartColours";
import { ColorSwatch, TokenSwatch } from "./ColorSwatch";
import { useComputedStyle } from "./computedStyle";
import { DocPointer, PatternGroup, PatternSection } from "./PatternSection";

const TOKEN_GROUPS: { id: string; title: string; tokens: string[] }[] = [
  {
    id: "renew-surface-colors",
    title: "Surfaces",
    tokens: [
      "background",
      "card",
      "surface-elevated",
      "surface-elevated-border",
      "surface-overlay",
      "surface-overlay-border",
      "popover",
      "border",
      "input",
      "scrim",
    ],
  },
  {
    id: "renew-text-colors",
    title: "Text",
    tokens: ["foreground", "text-secondary", "text-tertiary", "text-muted", "muted-foreground"],
  },
  {
    id: "renew-action-colors",
    title: "Action and accent",
    tokens: ["primary", "primary-hover", "primary-subtle", "ring", "page-accent"],
  },
  {
    id: "renew-attention",
    title: "Attention",
    tokens: ["attention", "attention-bg", "attention-border"],
  },
  {
    id: "renew-status-colors",
    title: "Status",
    tokens: ["success", "destructive", "destructive-subtle"],
  },
];

const CHART_TOKENS = [1, 2, 3, 4, 5, 6, 7].map((n) => `chart-${n}`);

const CALLOUT_GRADIENTS = ["callout-primary", "callout-secondary", "callout-card"];

// Each step must be a literal class so Tailwind generates it. Ordered by size;
// the px shown is read back from the browser.
const TYPE_SCALE: { sizeClass: string; use: string }[] = [
  { sizeClass: "text-4xs", use: "Tiny tags and badges, small avatar initials" },
  { sizeClass: "text-3xs", use: "Chart labels, compact metadata" },
  { sizeClass: "text-connector", use: "WaterfallConnector text" },
  { sizeClass: "text-2xs", use: "Section labels, metadata, helper text" },
  { sizeClass: "text-xs", use: "Tailwind default" },
  { sizeClass: "text-ui", use: "Tier headings, item and list rows" },
  { sizeClass: "text-sm", use: "Tailwind default" },
  { sizeClass: "text-ui-lg", use: "Tier totals, larger inline amounts" },
  { sizeClass: "text-base", use: "Tailwind default" },
  { sizeClass: "text-lg", use: "Tailwind default" },
  { sizeClass: "text-xl", use: "Tailwind default" },
  { sizeClass: "text-2xl", use: "Tailwind default" },
  { sizeClass: "text-hero", use: "Hero amount" },
];

const FONT_ROLES = [
  { fontClass: "font-heading", role: "Headings, tier names, buttons", sample: "Committed" },
  { fontClass: "font-body", role: "Labels, descriptions, metadata", sample: "Council tax" },
  { fontClass: "font-numeric", role: "Every monetary value", sample: "£1,234.56" },
];

function SwatchGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-3 gap-4 sm:grid-cols-5">{children}</div>;
}

function TypeStep({ sizeClass, use }: { sizeClass: string; use: string }) {
  const [ref, fontSize] = useComputedStyle<HTMLSpanElement>("font-size");
  return (
    <div className="flex items-baseline gap-4 border-b border-border py-2 last:border-0">
      <span className="w-28 shrink-0 font-numeric text-2xs text-text-tertiary">{sizeClass}</span>
      <span className="w-12 shrink-0 font-numeric text-2xs text-text-tertiary">{fontSize}</span>
      <span ref={ref} className={`${sizeClass} min-w-0 flex-1 truncate text-foreground`}>
        Net income £5,200
      </span>
      <span className="hidden shrink-0 text-xs text-text-tertiary sm:inline">{use}</span>
    </div>
  );
}

function SizeToken({
  name,
  property,
  children,
}: {
  name: string;
  property: string;
  children: (ref: RefObject<HTMLDivElement>) => ReactNode;
}) {
  const [ref, value] = useComputedStyle<HTMLDivElement>(property);
  return (
    <div className="flex items-center gap-4">
      <span className="w-28 shrink-0 font-numeric text-2xs text-text-tertiary">{name}</span>
      <span className="w-12 shrink-0 font-numeric text-2xs text-text-tertiary">{value}</span>
      <div className="min-w-0 flex-1">{children(ref)}</div>
    </div>
  );
}

export function FoundationRenewPatterns() {
  return (
    <PatternGroup title="Foundation">
      <PatternSection id="renew-tier-colors" title="Tier colours" doc="§ 1.2 Tier Colours">
        <SwatchGrid>
          {TIER_ORDER.map((tier) => (
            <ColorSwatch
              key={tier}
              label={TIERS[tier].label}
              color={TIERS[tier].color}
              note={TIERS[tier].textClass}
            />
          ))}
        </SwatchGrid>
        <SwatchGrid>
          {TIER_ORDER.map((tier) => (
            <TokenSwatch key={tier} token={`${TIERS[tier].token}-subtle`} />
          ))}
        </SwatchGrid>
      </PatternSection>

      <PatternSection id="renew-chart-colors" title="Chart colours" doc="§ 1.2 Chart Colours">
        <SwatchGrid>
          {Object.entries(chartColours).map(([name, color]) => (
            <ColorSwatch key={name} label={name} color={color} />
          ))}
        </SwatchGrid>
        <SwatchGrid>
          {CHART_TOKENS.map((token) => (
            <TokenSwatch key={token} token={token} />
          ))}
        </SwatchGrid>
        <div className="space-y-2">
          <p className="text-xs text-text-tertiary">tierShades(tier, 7) — breakdown segments</p>
          {ITEM_TIERS.map((tier) => (
            <div key={tier} className="flex h-5 overflow-hidden rounded-sm">
              {tierShades(tier, 7).map((shade) => (
                <div key={shade} className="flex-1" style={{ backgroundColor: shade }} />
              ))}
            </div>
          ))}
        </div>
      </PatternSection>

      {TOKEN_GROUPS.map(({ id, title, tokens }) => (
        <PatternSection key={id} id={id} title={title} doc="§ 1.2 Colour Tokens">
          <SwatchGrid>
            {tokens.map((token) => (
              <TokenSwatch key={token} token={token} />
            ))}
          </SwatchGrid>
        </PatternSection>
      ))}

      <PatternSection
        id="renew-callout-gradients"
        title="Callout gradients"
        doc="§ 1.2 Callout Gradients"
      >
        <div className="flex flex-wrap gap-8">
          {CALLOUT_GRADIENTS.map((name) => (
            <div key={name} className="space-y-1">
              <span
                className="bg-clip-text font-heading text-2xl font-extrabold text-transparent"
                style={{
                  backgroundImage: `linear-gradient(to right, hsl(var(--${name}-from)), hsl(var(--${name}-to)))`,
                }}
              >
                finplan
              </span>
              <p className="font-numeric text-3xs text-text-tertiary">--{name}-from / -to</p>
            </div>
          ))}
        </div>
      </PatternSection>

      <PatternSection id="renew-typography" title="Type scale" doc="§ 1.3 Type Scale">
        <div className="grid grid-cols-3 gap-4">
          {FONT_ROLES.map(({ fontClass, role, sample }) => (
            <div key={fontClass} className="space-y-1">
              <p className={`${fontClass} text-lg text-foreground`}>{sample}</p>
              <p className="font-numeric text-2xs text-text-tertiary">{fontClass}</p>
              <p className="text-xs text-text-tertiary">{role}</p>
            </div>
          ))}
        </div>
        <div>
          {TYPE_SCALE.map((step) => (
            <TypeStep key={step.sizeClass} {...step} />
          ))}
        </div>
      </PatternSection>

      <PatternSection id="renew-spacing" title="Size tokens" doc="§ 1.4 Spacing and Layout">
        <div className="space-y-3">
          <SizeToken name="size-dot" property="width">
            {(ref) => <div ref={ref} className="size-dot rounded-full bg-attention" aria-hidden />}
          </SizeToken>
          <SizeToken name="pl-indent" property="padding-left">
            {(ref) => (
              <div ref={ref} className="rounded-sm bg-surface-elevated pl-indent">
                <div className="bg-card px-2 py-1 text-xs text-text-secondary">
                  Expanded row, aligned under the item name
                </div>
              </div>
            )}
          </SizeToken>
          <SizeToken name="w-panel" property="width">
            {(ref) => (
              <div
                ref={ref}
                className="w-panel rounded-sm border border-border bg-surface-elevated px-2 py-1 text-xs text-text-secondary"
              >
                Two-panel layout left column
              </div>
            )}
          </SizeToken>
        </div>
        <DocPointer
          what="the 4px/8px spacing grid (Tailwind's default scale)"
          doc="design-system.md § 1.4"
        />
      </PatternSection>
    </PatternGroup>
  );
}
