import { FREQUENCY_LABELS, type Frequency } from "@finplan/shared";
import { formatTwoLineAmount } from "./formatAmount";
import type { TierConfig } from "@/config/tiers";
import type { ItemLifecycleState } from "@finplan/shared";
import { isStale } from "@/utils/dates";
import { useFormatCurrency, useShowPence } from "@/hooks/useFormatCurrency";

interface ItemPeriod {
  id: string;
  startDate: string | Date;
  endDate?: string | Date | null;
  amount: number;
}

interface WaterfallItem {
  id: string;
  name: string;
  amount: number;
  spendType: Frequency;
  subcategoryId: string;
  subcategoryName: string;
  notes: string | null;
  lastReviewedAt: Date;
  sortOrder: number;
  memberId?: string | null;
  lifecycleState?: ItemLifecycleState;
  nextPeriod?: { amount: number; startDate: string | Date } | null;
  periods?: ItemPeriod[];
}

interface MemberInfo {
  id: string;
  firstName: string;
}

interface Props {
  item: WaterfallItem;
  config: TierConfig;
  isExpanded: boolean;
  onToggle: () => void;
  now: Date;
  stalenessMonths?: number;
  members?: MemberInfo[];
  /**
   * The open detail. Rendered whether or not the row is expanded: the caller
   * gates it inside an AnimatePresence, so the open and close can animate.
   */
  children?: React.ReactNode;
}

export default function ItemRow({
  item,
  config,
  isExpanded,
  onToggle,
  now,
  stalenessMonths = 12,
  members = [],
  children,
}: Props) {
  const formatCurrency = useFormatCurrency();
  const showPence = useShowPence();
  const amounts = formatTwoLineAmount(item.amount, item.spendType, showPence);
  const stale = isStale(item.lastReviewedAt, stalenessMonths, now);

  const memberLabel = item.memberId
    ? (members.find((m) => m.id === item.memberId)?.firstName ?? "Household")
    : "Household";

  const lifecycleClass =
    item.lifecycleState === "future"
      ? "opacity-55 border border-foreground/10"
      : item.lifecycleState === "expired"
        ? "opacity-35"
        : "";

  return (
    <div className={lifecycleClass}>
      <button
        type="button"
        data-testid={`item-row-${item.id}`}
        onClick={onToggle}
        className={[
          "flex w-full items-start gap-2 px-4 py-2.5 text-left text-ui transition-colors",
          config.hoverBgClass,
          isExpanded ? `${config.expandedBgClass} border-l-2 ${config.borderClass} pl-[14px]` : "",
        ].join(" ")}
      >
        {/* Stale dot — fixed-width column */}
        <span className="w-2 shrink-0 flex items-center justify-center mt-1">
          {stale && (
            <span
              data-testid="stale-dot"
              className="h-1.5 w-1.5 rounded-full bg-attention"
              aria-hidden
            />
          )}
        </span>

        {/* Left: name + metadata */}
        <span className="flex-1 flex flex-col gap-px">
          <span className="flex items-center text-text-secondary">
            {item.name}
            {item.lifecycleState === "future" && item.periods?.[0]?.startDate && (
              <span
                className={`text-4xs font-semibold uppercase tracking-[0.08em] px-2 py-0.5 rounded ${config.textClass} ${config.badgeClass} border ml-2`}
              >
                From{" "}
                {new Date(item.periods[0].startDate).toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </span>
            )}
          </span>
          <span className="text-2xs text-text-tertiary">
            {FREQUENCY_LABELS[item.spendType]} · {item.subcategoryName} · {memberLabel}
          </span>
        </span>

        {/* Right: amounts + next period indicator */}
        <span className="flex flex-col items-end gap-px">
          <span className="flex items-center gap-2">
            <span
              className={[
                "font-numeric",
                amounts.monthly.bright ? "text-text-secondary" : "text-text-tertiary",
              ].join(" ")}
            >
              {amounts.monthly.value}
            </span>
            {item.nextPeriod && (
              <span className="flex items-center gap-1 font-numeric text-2xs">
                <span className="text-text-muted">&rarr;</span>
                <span className={`${config.textClass} opacity-70`}>
                  {formatCurrency(item.nextPeriod.amount)}
                </span>
                <span className="font-body text-3xs text-text-muted">
                  from{" "}
                  {new Date(item.nextPeriod.startDate).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                  })}
                </span>
              </span>
            )}
          </span>
          {amounts.yearly && (
            <span
              className={[
                "font-numeric text-2xs",
                amounts.yearly.bright ? "text-text-secondary" : "text-text-tertiary",
              ].join(" ")}
            >
              {amounts.yearly.value}
            </span>
          )}
        </span>
      </button>
      {children}
    </div>
  );
}
