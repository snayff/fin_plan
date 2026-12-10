// Panel anatomy: the real header, nav and breadcrumb components with sample props.
import { useState } from "react";
import { PageHeader } from "@/components/common/PageHeader";
import { LeftNavButton } from "@/components/common/LeftNavButton";
import { RightPanelHeader } from "@/components/common/RightPanelHeader";
import { Breadcrumb } from "@/components/common/Breadcrumb";
import GhostAddButton from "@/components/tier/GhostAddButton";
import { TIERS } from "@/config/tiers";
import { PatternGroup, PatternSection } from "./PatternSection";
import { PatternExample } from "./PatternExample";

const noop = () => {};

const SETTINGS_NAV = ["Profile", "Household", "Staleness", "Security"];
const COMMITTED_NAV = [
  { name: "Housing", amount: "£1,400" },
  { name: "Utilities", amount: "£320" },
  { name: "Insurance", amount: "£85" },
];

function NavList() {
  const [selected, setSelected] = useState(SETTINGS_NAV[0]);
  return (
    <div>
      {SETTINGS_NAV.map((name) => (
        <LeftNavButton
          key={name}
          selected={selected === name}
          onClick={() => setSelected(name)}
          indicatorLayoutId="showcase-nav-accent"
        >
          {name}
        </LeftNavButton>
      ))}
    </div>
  );
}

function TierNavList() {
  const [selected, setSelected] = useState(COMMITTED_NAV[0]!.name);
  return (
    <div>
      {COMMITTED_NAV.map(({ name, amount }) => (
        <LeftNavButton
          key={name}
          selected={selected === name}
          onClick={() => setSelected(name)}
          trailing={amount}
          accent={TIERS.committed}
          indicatorLayoutId="showcase-nav-tier"
        >
          {name}
        </LeftNavButton>
      ))}
    </div>
  );
}

export function LayoutRenewPatterns() {
  return (
    <PatternGroup title="Panel layout">
      <PatternSection id="page-header" title="PageHeader" doc="§ 3.1 Left Panel Header Anatomy">
        <div className="grid grid-cols-2 gap-4">
          <PatternExample label="Non-tier page (page accent)" className="p-0">
            <PageHeader title="Settings" />
          </PatternExample>
          <PatternExample label="Tier page with total" className="p-0">
            <PageHeader title="Income" colorClass={TIERS.income.textClass} total={5200} />
          </PatternExample>
          <PatternExample label="With context name" className="p-0">
            <PageHeader title="Gifts" contextName="Smith household" />
          </PatternExample>
        </div>
      </PatternSection>

      <PatternSection id="left-nav-button" title="LeftNavButton" doc="§ 3.1 Left Panel Navigation">
        <div className="grid grid-cols-2 gap-4">
          <PatternExample label="Page accent — click to move the indicator" className="px-0">
            <NavList />
          </PatternExample>
          <PatternExample
            label="Tier accent (TIERS.committed) with trailing amount"
            className="px-0"
          >
            <TierNavList />
          </PatternExample>
        </div>
      </PatternSection>

      <PatternSection
        id="right-panel-header"
        title="RightPanelHeader + GhostAddButton"
        doc="§ 3.1 Right Panel Header Anatomy"
      >
        <PatternExample label="Title, meta and the add action" className="p-0">
          <RightPanelHeader
            title="Utilities"
            meta={<span className="text-xs text-text-tertiary">4 items</span>}
            actions={<GhostAddButton onClick={noop} />}
          />
        </PatternExample>
      </PatternSection>

      <PatternSection id="breadcrumb" title="Breadcrumb" doc="§ 2 Breadcrumb">
        <PatternExample
          label="Two segments at most; the back button returns to the parent"
          className="p-0"
        >
          <Breadcrumb parent="Committed" current="Council tax" onBack={noop} />
        </PatternExample>
      </PatternSection>
    </PatternGroup>
  );
}
