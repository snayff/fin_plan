import { describe, it, expect, mock } from "bun:test";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { server } from "@/test/msw/server";
import { mockRoute } from "@/test/msw/contract";
import { settingsFixture } from "@/test/msw/fixtures";
import { queryKeys } from "@/hooks/queryKeys";
import type { CommittedBillRow } from "@finplan/shared";
import type { ComponentProps } from "react";

import { CommittedBillsPanel } from "./CommittedBillsPanel";

function buildBill(overrides: Partial<CommittedBillRow> = {}): CommittedBillRow {
  return {
    id: "bill-1",
    householdId: "hh-1",
    name: "Rent",
    amount: 1200,
    memberId: null,
    sortOrder: 0,
    lastReviewedAt: new Date("2026-01-01"),
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    ...overrides,
  } as CommittedBillRow;
}

function renderPanel(props: Partial<ComponentProps<typeof CommittedBillsPanel>> = {}) {
  return renderWithProviders(
    <CommittedBillsPanel
      bills={[buildBill()]}
      onSelectBill={() => {}}
      onBack={() => {}}
      selectedItemId={null}
      {...props}
    />
  );
}

describe("CommittedBillsPanel", () => {
  it("renders an empty state when there are no bills", () => {
    renderPanel({ bills: [] });
    expect(screen.getByText("No monthly bills added yet")).toBeTruthy();
  });

  it("renders bills with formatted amounts", () => {
    renderPanel({ selectedItemId: "bill-1" });
    expect(screen.getByText("Rent")).toBeTruthy();
    expect(screen.getByText(/£1,200/)).toBeTruthy();
  });

  it("fires onSelectBill with the mapped item when a bill is clicked", () => {
    const onSelectBill = mock(() => {});
    renderPanel({ onSelectBill });
    fireEvent.click(screen.getByText("Rent"));
    expect(onSelectBill).toHaveBeenCalledWith(
      expect.objectContaining({ id: "bill-1", type: "committed_bill", amount: 1200 })
    );
  });

  // Reviewed ~9 months before the test 'now' (#112). Until settings load the default
  // 6-month threshold applies, so the hidden case only passes once 24 takes effect.
  it.each([
    [6, true],
    [24, false],
  ])(
    "with a %i-month committed_item threshold, shows the stale badge: %p",
    async (months, stale) => {
      const { stalenessThresholds } = settingsFixture;
      server.use(
        mockRoute("GET /api/settings", {
          ...settingsFixture,
          stalenessThresholds: { ...stalenessThresholds, committed_item: months },
        })
      );
      const lastReviewedAt = new Date(Date.now() - 1000 * 60 * 60 * 24 * 280).toISOString();
      const { queryClient } = renderPanel({ bills: [buildBill({ lastReviewedAt })] });
      await waitFor(() => {
        expect(queryClient.getQueryState(queryKeys.settings.settings)?.status).toBe("success");
        expect(screen.queryByText(/mo ago/) !== null).toBe(stale);
      });
    }
  );

  it("fires onBack from the breadcrumb button", () => {
    const onBack = mock(() => {});
    renderPanel({ bills: [], onBack });
    fireEvent.click(screen.getByRole("button", { name: /Committed/ }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
