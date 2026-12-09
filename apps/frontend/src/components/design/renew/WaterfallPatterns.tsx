// The waterfall's own components, rendered from sample data.
import { useState } from "react";
import type { ShortfallItem, SubcategoryTotal, WaterfallSummary } from "@finplan/shared";
import { WaterfallLeftPanel } from "@/components/overview/WaterfallLeftPanel";
import { WaterfallConnector } from "@/components/overview/WaterfallConnector";
import { StalenessIndicator } from "@/components/common/StalenessIndicator";
import { ShortfallBadge } from "@/components/common/ShortfallBadge";
import { ButtonPair } from "@/components/common/ButtonPair";
import { NudgeCard } from "@/components/common/NudgeCard";
import { PatternGroup, PatternSection } from "./PatternSection";
import { PatternExample } from "./PatternExample";

const noop = () => {};

/** An ISO datetime `months` months before now. */
function monthsAgo(months: number): string {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.toISOString();
}

/** A calendar date (`YYYY-MM-DD`) `days` days from now. */
function daysFromNow(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

function subcategory(
  id: string,
  name: string,
  monthlyTotal: number,
  reviewedMonthsAgo: number
): SubcategoryTotal {
  return {
    id,
    name,
    sortOrder: 0,
    monthlyTotal,
    oldestReviewedAt: monthsAgo(reviewedMonthsAgo),
    itemCount: 1,
  };
}

// Income 5,200 − committed 2,250 − discretionary 1,500 = surplus 1,450. Two
// subcategories are past their default staleness threshold.
const SAMPLE_SUMMARY: WaterfallSummary = {
  income: {
    total: 5200,
    byType: [],
    bySubcategory: [
      subcategory("income-salary", "Salary", 4800, 2),
      subcategory("income-other", "Other income", 400, 14),
    ],
    monthly: [],
    nonMonthly: [],
    oneOff: [],
  },
  committed: {
    monthlyTotal: 2100,
    monthlyAvg12: 150,
    bySubcategory: [
      subcategory("committed-housing", "Housing", 1400, 1),
      subcategory("committed-utilities", "Utilities", 700, 8),
    ],
    bills: [],
    nonMonthlyBills: [],
  },
  discretionary: {
    total: 1500,
    bySubcategory: [
      subcategory("discretionary-food", "Food", 600, 3),
      subcategory("discretionary-savings", "Savings", 900, 1),
    ],
    categories: [],
    savings: { total: 0, allocations: [] },
  },
  surplus: { amount: 1450, percentOfIncome: 27.9 },
};

const SHORTFALL_ITEMS: ShortfallItem[] = [
  {
    itemType: "committed_item",
    itemId: "shortfall-council-tax",
    itemName: "Council tax",
    tierKey: "committed",
    dueDate: daysFromNow(9),
    amount: 180,
  },
];

function ButtonPairDemo() {
  const [saving, setSaving] = useState(false);
  return (
    <ButtonPair
      leftLabel="Cancel"
      rightLabel={saving ? "Saving…" : "Save"}
      onLeftClick={() => setSaving(false)}
      onRightClick={() => setSaving(true)}
      isLoading={saving}
    />
  );
}

export function WaterfallPatterns() {
  return (
    <PatternGroup title="Waterfall">
      <PatternSection
        id="waterfall-tier-row"
        title="WaterfallLeftPanel"
        doc="§ 2 WaterfallTierRow, § 3.3"
      >
        <PatternExample
          label="Tier headings, subcategory rows, stale badges and connectors (sample summary)"
          className="w-panel bg-background p-0"
        >
          {/* isSnapshot keeps the shortfall query off; the badge is shown on its own below. */}
          <WaterfallLeftPanel summary={SAMPLE_SUMMARY} selectedItemId={null} isSnapshot />
        </PatternExample>
      </PatternSection>

      <PatternSection
        id="waterfall-connector"
        title="WaterfallConnector"
        doc="§ 1.3 Cascade Connectors"
      >
        <PatternExample label="Between adjacent tiers" className="w-panel">
          <WaterfallConnector text="minus committed" />
          <WaterfallConnector text="equals" />
        </PatternExample>
      </PatternSection>

      <PatternSection
        id="staleness-indicator"
        title="StalenessIndicator + ShortfallBadge"
        doc="§ 2 StalenessIndicator"
      >
        <div className="grid grid-cols-2 gap-4">
          <PatternExample label="Last reviewed past its 12-month threshold">
            <StalenessIndicator lastReviewedAt={monthsAgo(14)} thresholdMonths={12} />
          </PatternExample>
          <PatternExample label="Shortfall badge (hover for the tooltip)">
            <ShortfallBadge
              daysToFirst={9}
              count={SHORTFALL_ITEMS.length}
              items={SHORTFALL_ITEMS}
              balanceToday={340}
              lowest={{ value: -120, date: daysFromNow(9) }}
              showPence={false}
            />
          </PatternExample>
        </div>
        <p className="text-xs text-text-tertiary">
          A current value renders nothing: silence means reviewed.
        </p>
      </PatternSection>

      <PatternSection id="button-pair" title="ButtonPair" doc="§ 2 ButtonPair">
        <div className="grid grid-cols-2 gap-4">
          <PatternExample label="Affirmative on the right; click it for the success flash">
            <ButtonPair
              leftLabel="Edit"
              rightLabel="Still correct ✓"
              onLeftClick={noop}
              onRightClick={noop}
              rightClickFlash
            />
          </PatternExample>
          <PatternExample label="Loading — click Save, Cancel resets">
            <ButtonPairDemo />
          </PatternExample>
        </div>
      </PatternSection>

      <PatternSection id="nudge-card" title="NudgeCard" doc="§ 2 NudgeCard, § 4.3">
        <div className="grid grid-cols-2 gap-4">
          <PatternExample label="Arithmetic and options, never advice">
            <NudgeCard
              message="Your ISA allowance has £11,600 remaining before 5 April."
              options={["Add a savings allocation", "Leave it for this year"]}
            />
          </PatternExample>
          <PatternExample label="With an action">
            <NudgeCard
              message="3 committed items haven't been reviewed in over 6 months."
              actionLabel="Review them"
              onAction={noop}
            />
          </PatternExample>
        </div>
      </PatternSection>
    </PatternGroup>
  );
}
