import { PageHeader } from "@/components/common/PageHeader";
import { LeftNavButton } from "@/components/common/LeftNavButton";

export interface SettingsNavItem {
  id: string;
  label: string;
  group?: string;
}

interface SettingsLeftPanelProps {
  title: string;
  subLabel?: string;
  contextName?: string;
  activeId: string;
  items: SettingsNavItem[];
  onNavClick: (id: string) => void;
}

export function SettingsLeftPanel({
  title,
  subLabel,
  contextName,
  activeId,
  items,
  onNavClick,
}: SettingsLeftPanelProps) {
  const version = import.meta.env.VITE_APP_VERSION ?? "dev";
  const hasGroups = items.some((i) => i.group);

  const groups = hasGroups
    ? items.reduce<{ key: string; items: SettingsNavItem[] }[]>((acc, item) => {
        const key = item.group ?? "";
        const last = acc[acc.length - 1];
        if (last && last.key === key) last.items.push(item);
        else acc.push({ key, items: [item] });
        return acc;
      }, [])
    : [{ key: "", items }];

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0">
        <PageHeader title={title} contextName={contextName} />
        {subLabel && (
          <p className="px-4 -mt-2 pb-3 text-xs font-medium text-text-tertiary">{subLabel}</p>
        )}
      </div>
      <nav aria-label="Settings sections" className="flex-1 min-h-0 overflow-y-auto">
        {groups.map((g) => (
          <div key={g.key || "flat"}>
            {g.key && <p className="label-detail px-4 pt-3 pb-1">{g.key}</p>}
            {g.items.map((item) => {
              const isActive = item.id === activeId;
              return (
                <LeftNavButton
                  key={item.id}
                  selected={isActive}
                  onClick={() => onNavClick(item.id)}
                >
                  {item.label}
                </LeftNavButton>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="shrink-0 border-t border-foreground/10 px-4 py-3 flex justify-between text-sm">
        <span className="text-text-tertiary">finplan</span>
        <span className="font-numeric text-xs text-text-tertiary">v{version}</span>
      </div>
    </div>
  );
}
