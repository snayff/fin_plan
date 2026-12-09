/**
 * DesignRenewPage — dev only, at /design-renew.
 *
 * A showcase of the real components (src/components/**) with sample props and
 * of the real tokens (src/config/tiers.ts, src/config/chartColours.ts, the CSS
 * variables in src/index.css). Nothing here re-implements a component or types
 * a colour value, so it cannot drift from the product.
 *
 * Rules: docs/2. design/design-system.md. Principles: docs/2. design/design-anchors.md.
 */
import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useInRouterContext } from "react-router-dom";
import { GlossaryPopoverProvider } from "@/components/help/GlossaryPopoverContext";
import { Toaster } from "@/components/common/Toast";
import { ComponentRenewPatterns } from "@/components/design/renew/ComponentRenewPatterns";
import { DataDisplayRenewPatterns } from "@/components/design/renew/DataDisplayRenewPatterns";
import { DesignRenewSidebar } from "@/components/design/renew/DesignRenewSidebar";
import { FeedbackRenewPatterns } from "@/components/design/renew/FeedbackRenewPatterns";
import { FoundationRenewPatterns } from "@/components/design/renew/FoundationRenewPatterns";
import { LayoutRenewPatterns } from "@/components/design/renew/LayoutRenewPatterns";
import { WaterfallPatterns } from "@/components/design/renew/WaterfallPatterns";

/**
 * In dev the page mounts outside the router and before auth (src/App.tsx), so
 * it brings its own context. Its query client never fetches: a request would
 * 401 and the API client would redirect to /login. Components that read a
 * query (the show-pence setting, staleness thresholds) fall back to their
 * defaults. Inside the app's router (the Layout route) it reuses the app's
 * router and Toaster.
 */
function ShowcaseProviders({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { enabled: false, retry: false } } })
  );
  const inRouter = useInRouterContext();
  const content = (
    <QueryClientProvider client={client}>
      <GlossaryPopoverProvider>{children}</GlossaryPopoverProvider>
    </QueryClientProvider>
  );
  if (inRouter) return content;
  return (
    <MemoryRouter>
      {content}
      <Toaster />
    </MemoryRouter>
  );
}

export default function DesignRenewPage() {
  return (
    <ShowcaseProviders>
      <div className="flex h-screen overflow-hidden bg-background text-foreground">
        <div className="h-full w-56 shrink-0 overflow-y-auto border-r border-border">
          <DesignRenewSidebar />
        </div>
        <div className="h-full min-h-0 flex-1 overflow-y-auto">
          <div className="max-w-4xl space-y-16 px-8 py-8">
            <p className="text-sm text-text-secondary">
              Live components and tokens. Rules live in{" "}
              <span className="font-numeric text-xs">docs/2. design/design-system.md</span>; product
              principles in <span className="font-numeric text-xs">design-anchors.md</span>.
            </p>
            <FoundationRenewPatterns />
            <LayoutRenewPatterns />
            <WaterfallPatterns />
            <ComponentRenewPatterns />
            <FeedbackRenewPatterns />
            <DataDisplayRenewPatterns />
            <div className="h-16" />
          </div>
        </div>
      </div>
    </ShowcaseProviders>
  );
}
