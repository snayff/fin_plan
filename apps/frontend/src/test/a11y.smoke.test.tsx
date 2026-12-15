/**
 * A11y smoke pass for the mobile-accessibility work.
 *
 * Mounts each of the new primitives plus a representative authenticated-page
 * structure (PageHeader + TwoPanelLayout) and asserts no axe violations. Heavy
 * top-level pages (Overview, Tier pages, Assets) are out of scope here — they
 * require MSW fixtures + the full auth context and are better exercised by
 * the per-page test files that already exist.
 *
 * Manual TalkBack pass on Android remains in Phase 5 of the plan; this file
 * is the automated portion. iOS verification gap documented in the plan.
 */

import { afterEach, beforeEach, describe, mock, test } from "bun:test";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderWithProviders } from "./helpers/render";
import { expectNoA11yViolations } from "./a11y";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/common/PageHeader";
import { TwoPanelLayout } from "@/components/layout/TwoPanelLayout";
import { MobileUnsupportedNotice } from "@/components/common/MobileUnsupportedNotice";
import { Dialog, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";

// Stub the React Query-backed value animator so PageHeader's total renders without
// pulling in MSW + QueryClient. We're testing a11y attributes here, not the
// animation behaviour.
mock.module("@/hooks/useAnimatedValue", () => ({
  useAnimatedValue: (target: number) => target,
}));

const originalMatchMedia = window.matchMedia;

function setViewport(mobile: boolean) {
  window.matchMedia = ((media: string) => ({
    matches: mobile,
    media,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

const twoPanel = (extra: { selectedKey?: null }, detail: string) => (
  <div className="h-[600px]">
    <TwoPanelLayout
      label="Income"
      {...extra}
      left={
        <div className="flex h-full flex-col">
          <PageHeader title="Income" />
          <div className="flex-1 overflow-y-auto" />
        </div>
      }
      right={<div className="p-4">{detail}</div>}
    />
  </div>
);

const dialog = (variant: "sheet" | "fullscreen", title: string, id: string, type?: string) => (
  <Dialog open>
    <ResponsiveDialogContent variant={variant}>
      <DialogTitle>{title}</DialogTitle>
      <div>
        <Label htmlFor={id}>{title}</Label>
        <Input id={id} type={type} />
      </div>
    </ResponsiveDialogContent>
  </Dialog>
);

describe("a11y smoke — mobile-accessibility primitives", () => {
  beforeEach(() => setViewport(false));
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  test("Button — all sizes and variants render without a11y violations", async () => {
    const { container } = render(
      <>
        <Button>Default</Button>
        <Button size="sm">Small</Button>
        <Button size="lg">Large</Button>
        <Button size="icon" aria-label="Settings">
          <span aria-hidden="true">⚙</span>
        </Button>
        <Button variant="destructive">Delete</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="ghost">Ghost</Button>
      </>
    );
    await expectNoA11yViolations(container);
  });

  test("Input + Label — labelled input is a11y-clean", async () => {
    const { container } = render(
      <div>
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" placeholder="you@example.com" />
      </div>
    );
    await expectNoA11yViolations(container);
  });

  test.each<[string, boolean, () => ReactNode]>([
    [
      "PageHeader (no back button) — clean on desktop",
      false,
      () => <PageHeader title="Income" total={3500} />,
    ],
    [
      "PageHeader (with onBack) — mobile back button has accessible name",
      true,
      () => <PageHeader title="Pension" onBack={() => {}} />,
    ],
    [
      "TwoPanelLayout — desktop mode renders both panels cleanly",
      false,
      () => twoPanel({}, "Detail content"),
    ],
    [
      "TwoPanelLayout — mobile push-nav (left only) is clean",
      true,
      () => twoPanel({ selectedKey: null }, "Detail"),
    ],
    [
      "MobileUnsupportedNotice — soft-block screen is accessible",
      false,
      () => <MobileUnsupportedNotice pageName="Goals" />,
    ],
    [
      "ResponsiveDialog — sheet variant on mobile is a11y-clean",
      true,
      () => dialog("sheet", "Edit asset", "name"),
    ],
    [
      "ResponsiveDialog — fullscreen variant on mobile is a11y-clean",
      true,
      () => dialog("fullscreen", "Search", "q", "search"),
    ],
  ])("%s", async (_name, mobile, ui) => {
    setViewport(mobile);
    const { container } = renderWithProviders(ui());
    await expectNoA11yViolations(container);
  });
});
