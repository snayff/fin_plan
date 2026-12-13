import type { CashflowProjection } from "@finplan/shared";
import { describe, it, expect, mock } from "bun:test";

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: undefined }),
}));

mock.module("@/utils/motion", () => ({
  usePrefersReducedMotion: () => true,
}));
import { renderWithProviders } from "@/test/helpers/render";
import { server } from "@/test/msw/server";
import { mockError, mockRoute } from "@/test/msw/contract";
import { CashflowSectionPanel } from "./CashflowSectionPanel";
import { fireEvent, screen, waitFor } from "@testing-library/react";

const projection: CashflowProjection = {
  startingBalance: 1000,
  latestKnownBalance: 1000,
  windowStart: { year: 2026, month: 4 },
  months: Array.from({ length: 12 }, (_, i) => ({
    year: 2026,
    month: ((i + 3) % 12) + 1,
    netChange: 100,
    openingBalance: 1000,
    closingBalance: 1100,
    dipBelowZero: false,
    tightestPoint: { value: 1000, day: 1 },
  })),
  projectedEndBalance: 2200,
  tightestDip: { value: 800, date: "2026-04-15" },
  avgMonthlySurplus: 100,
  oldestLinkedBalanceDate: "2026-04-01",
  youngestLinkedBalanceDate: "2026-04-01",
  linkedAccountCount: 1,
};

/** Render the panel with linkable accounts empty and the given extra handlers. */
function renderPanel(...handlers: Parameters<typeof server.use>) {
  server.use(mockRoute("GET /api/cashflow/linkable-accounts", []), ...handlers);
  return renderWithProviders(<CashflowSectionPanel />);
}
const yearViewShown = () =>
  waitFor(() => expect(screen.getAllByText(/starting balance/i).length).toBeGreaterThan(0));

describe("CashflowSectionPanel", () => {
  it("renders year view by default", async () => {
    renderPanel(mockRoute("GET /api/cashflow/projection", projection));
    await yearViewShown();
  });

  it("transitions to month detail when a bar is clicked", async () => {
    renderPanel(
      mockRoute("GET /api/cashflow/projection", projection),
      mockRoute("GET /api/cashflow/month", {
        year: 2026,
        month: 4,
        startingBalance: 1000,
        endBalance: 1500,
        netChange: 500,
        tightestPoint: { value: 800, day: 5 },
        amortisedDailyDiscretionary: 20,
        monthlyDiscretionaryTotal: 600,
        dailyTrace: [],
        events: [],
      })
    );
    const bar = await screen.findAllByRole("button", { name: /^[A-Z][a-z]{2} 2026/ });
    fireEvent.click(bar[0]!);
    expect(await screen.findByText(/← cashflow/i)).toBeTruthy();
  });

  it("renders no-accounts callout when household has no linked accounts", async () => {
    renderPanel(
      mockRoute("GET /api/cashflow/projection", {
        ...projection,
        linkedAccountCount: 0,
        startingBalance: 0,
      })
    );
    await waitFor(() => expect(screen.getByText(/£0 starting balance/i)).toBeTruthy());
  });

  it("shows an error with Retry when the projection fails to load", async () => {
    // Used to show the loading skeleton forever: the panel never read isError.
    renderPanel(mockError("GET /api/cashflow/projection", 500, "boom"));
    expect(await screen.findByText("Failed to load")).toBeTruthy();
    expect(screen.getByText("Couldn't load the cashflow projection.")).toBeTruthy();

    server.use(mockRoute("GET /api/cashflow/projection", projection));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await yearViewShown();
    expect(screen.queryByText("Failed to load")).toBeNull();
  });
});
