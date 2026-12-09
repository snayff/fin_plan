import { PageHeader } from "@/components/common/PageHeader";
import { GiftsBudgetSummary } from "./GiftsBudgetSummary";
import type { GiftBudgetSummary } from "@finplan/shared";
import { LeftNavButton } from "@/components/common/LeftNavButton";
import { TIER_CONFIGS } from "@/components/tier/tierConfig";

export type GiftsMode = "gifts" | "upcoming" | "config";

type Props = {
  mode: GiftsMode;
  onModeChange: (mode: GiftsMode) => void;
  budget: GiftBudgetSummary;
  readOnly: boolean;
};

const TABS: { id: GiftsMode; label: string }[] = [
  { id: "gifts", label: "Gifts" },
  { id: "upcoming", label: "Upcoming" },
  { id: "config", label: "Config" },
];

export function GiftsLeftAside({ mode, onModeChange, budget, readOnly }: Props) {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Gifts" />
      <div className="flex-1 min-h-0 overflow-y-auto">
        <GiftsBudgetSummary budget={budget} readOnly={readOnly} />
        <nav aria-label="Gift modes" className="mt-2 flex flex-col">
          {TABS.map((tab) => {
            const isActive = mode === tab.id;
            return (
              <LeftNavButton
                key={tab.id}
                selected={isActive}
                data-active={isActive}
                onClick={() => onModeChange(tab.id)}
                accent={TIER_CONFIGS.discretionary}
              >
                {tab.label}
              </LeftNavButton>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
