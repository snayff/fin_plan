// Anchors must match the PatternSection ids in each group.
const NAV = [
  {
    category: "Foundation",
    items: [
      { label: "Tier colours", anchor: "renew-tier-colors" },
      { label: "Chart colours", anchor: "renew-chart-colors" },
      { label: "Surfaces", anchor: "renew-surface-colors" },
      { label: "Text", anchor: "renew-text-colors" },
      { label: "Action and accent", anchor: "renew-action-colors" },
      { label: "Attention", anchor: "renew-attention" },
      { label: "Status", anchor: "renew-status-colors" },
      { label: "Callout gradients", anchor: "renew-callout-gradients" },
      { label: "Type scale", anchor: "renew-typography" },
      { label: "Size tokens", anchor: "renew-spacing" },
    ],
  },
  {
    category: "Panel layout",
    items: [
      { label: "PageHeader", anchor: "page-header" },
      { label: "LeftNavButton", anchor: "left-nav-button" },
      { label: "RightPanelHeader", anchor: "right-panel-header" },
      { label: "Breadcrumb", anchor: "breadcrumb" },
    ],
  },
  {
    category: "Waterfall",
    items: [
      { label: "WaterfallLeftPanel", anchor: "waterfall-tier-row" },
      { label: "WaterfallConnector", anchor: "waterfall-connector" },
      { label: "Staleness + shortfall", anchor: "staleness-indicator" },
      { label: "ButtonPair", anchor: "button-pair" },
      { label: "NudgeCard", anchor: "nudge-card" },
    ],
  },
  {
    category: "Components",
    items: [
      { label: "EntityAvatar", anchor: "entity-avatar" },
      { label: "Button", anchor: "button" },
      { label: "Input", anchor: "input-states" },
    ],
  },
  {
    category: "Feedback",
    items: [
      { label: "PanelState", anchor: "panel-state" },
      { label: "SkeletonLoader", anchor: "skeleton-loader" },
      { label: "StaleDataBanner", anchor: "stale-data-banner" },
      { label: "Toast", anchor: "toast-notifications" },
      { label: "Dialogs", anchor: "dialogs" },
    ],
  },
  {
    category: "Data display",
    items: [
      { label: "SummarySparkline", anchor: "history-sparkline" },
      { label: "IsaMemberBar", anchor: "isa-allowance-bar" },
      { label: "GhostedListEmpty", anchor: "empty-states" },
    ],
  },
];

export function DesignRenewSidebar() {
  return (
    <div className="px-4 py-8">
      <div className="mb-6 space-y-1">
        <p className="label-section">Dev only</p>
        <h2 className="font-heading text-base font-semibold text-foreground">
          finplan design system
        </h2>
        <a
          href="/overview"
          className="inline-block text-xs text-text-tertiary hover:text-foreground"
        >
          ← Back to app
        </a>
      </div>
      <nav aria-label="Showcase sections" className="space-y-6">
        {NAV.map(({ category, items }) => (
          <div key={category}>
            <p className="label-section mb-2">{category}</p>
            <ul className="space-y-1">
              {items.map(({ label, anchor }) => (
                <li key={anchor}>
                  <a
                    href={`#${anchor}`}
                    className="block py-0.5 text-sm text-text-secondary transition-colors hover:text-foreground"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}
