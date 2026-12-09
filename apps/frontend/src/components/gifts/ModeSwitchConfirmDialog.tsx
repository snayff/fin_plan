import type { GiftPlannerMode } from "@finplan/shared";
import ConfirmDialog from "@/components/ui/ConfirmDialog";

type Props = {
  fromMode: GiftPlannerMode;
  toMode: GiftPlannerMode;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Mounted only while a switch is pending; the parent unmounts it to close. */
export function ModeSwitchConfirmDialog({ fromMode, toMode, onConfirm, onCancel }: Props) {
  const isDestructive = fromMode === "synced" && toMode === "independent";
  return (
    <ConfirmDialog
      isOpen
      onClose={onCancel}
      onConfirm={onConfirm}
      title={`Switch to ${toMode === "synced" ? "Synced" : "Independent"} mode?`}
      variant={isDestructive ? "danger" : "info"}
      message={
        isDestructive ? (
          <div className="space-y-2">
            <p>The following will be deleted:</p>
            <ul className="list-disc pl-5 text-xs text-foreground/50">
              <li>The &quot;Gifts&quot; Discretionary item managed by the planner</li>
              <li>All of its yearly amount-period history</li>
              <li>The lock on the Gifts subcategory (you can add items manually after)</li>
            </ul>
            <p className="text-xs text-text-tertiary">
              People, events, allocations, and per-year budgets are preserved.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <p>The following will be created:</p>
            <ul className="list-disc pl-5 text-xs text-foreground/50">
              <li>A planner-owned &quot;Gifts&quot; Discretionary item</li>
              <li>A yearly amount period for the current year using your annual budget</li>
              <li>The Gifts subcategory becomes locked to that single item</li>
            </ul>
          </div>
        )
      }
    />
  );
}
