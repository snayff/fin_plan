export interface LegendEntry {
  colour: string;
  label: string;
  /** When given, the entry is a button that opens what it labels. */
  onSelect?: () => void;
}

interface DoughnutLegendProps {
  entries: LegendEntry[];
}

const MAX_ENTRIES = 7;

const LABEL_CLASS = "text-xs truncate font-body text-text-secondary";

export function DoughnutLegend({ entries }: DoughnutLegendProps) {
  const needsOverflow = entries.length > MAX_ENTRIES;
  const visible = needsOverflow ? entries.slice(0, MAX_ENTRIES - 1) : entries;
  const overflowCount = entries.length - visible.length;

  return (
    <ul className="flex flex-col gap-1.5">
      {visible.map((entry) => {
        const swatch = (
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: entry.colour }}
            aria-hidden="true"
          />
        );
        return (
          <li key={entry.label} className="flex items-center gap-2 min-w-0">
            {entry.onSelect ? (
              <button
                type="button"
                onClick={entry.onSelect}
                className="flex items-center gap-2 min-w-0 rounded text-left hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {swatch}
                <span className={LABEL_CLASS}>{entry.label}</span>
              </button>
            ) : (
              <>
                {swatch}
                <span className={LABEL_CLASS}>{entry.label}</span>
              </>
            )}
          </li>
        );
      })}
      {needsOverflow && (
        <li className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full shrink-0 bg-foreground/20" aria-hidden="true" />
          <span className="text-xs font-body text-text-tertiary">{overflowCount} others</span>
        </li>
      )}
    </ul>
  );
}
