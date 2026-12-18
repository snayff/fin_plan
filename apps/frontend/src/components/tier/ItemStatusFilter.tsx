import type { ItemLifecycleState } from "@finplan/shared";

interface Props {
  counts: Record<ItemLifecycleState, number>;
  selected: Set<ItemLifecycleState>;
  onChange: (selected: Set<ItemLifecycleState>) => void;
}

const LABELS: Record<ItemLifecycleState, string> = {
  active: "Active",
  future: "Future",
  expired: "Expired",
};

export default function ItemStatusFilter({ counts, selected, onChange }: Props) {
  function toggle(state: ItemLifecycleState) {
    const next = new Set(selected);
    if (next.has(state)) {
      // Don't allow deselecting all
      if (next.size > 1) next.delete(state);
    } else {
      next.add(state);
    }
    onChange(next);
  }

  return (
    <div className="flex gap-1 rounded-lg border border-border p-0.5 w-fit">
      {(["active", "future", "expired"] as const).map((state) => {
        const isEmpty = counts[state] === 0;
        return (
          <button
            key={state}
            type="button"
            disabled={isEmpty}
            onClick={() => toggle(state)}
            className={[
              "flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-body font-medium transition-colors duration-150",
              isEmpty
                ? "text-text-muted/40 cursor-not-allowed"
                : selected.has(state)
                  ? "bg-surface-elevated border border-surface-elevated-border text-foreground"
                  : "text-text-tertiary hover:text-text-secondary",
            ].join(" ")}
          >
            {LABELS[state]}
            <span className="font-numeric text-3xs opacity-50">{counts[state]}</span>
          </button>
        );
      })}
    </div>
  );
}
