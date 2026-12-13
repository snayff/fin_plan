import { describe, it, expect } from "bun:test";
import { screen, waitFor } from "@testing-library/react";
import type { IsaMemberPosition } from "@finplan/shared";
import { IsaAllowanceIndicator } from "../IsaAllowanceIndicator";
import { renderWithProviders } from "@/test/helpers/render";
import { server } from "@/test/msw/server";
import { mockRoute } from "@/test/msw/contract";
import { isaAllowanceFixture } from "@/test/msw/fixtures";
import { queryKeys } from "@/hooks/queryKeys";

const empty = {
  ...isaAllowanceFixture,
  taxYearStart: "2026-04-06",
  taxYearEnd: "2027-04-05",
  daysRemaining: 200,
  annualLimit: 20000,
  byMember: [] as IsaMemberPosition[],
};

const member = (
  memberId: string,
  name: string,
  used: number,
  forecast: number,
  monthlyPlanned: number
): IsaMemberPosition => ({
  memberId,
  name,
  used,
  forecast,
  forecastedYearTotal: used + forecast,
  monthlyPlanned,
  estimatedFlag: false,
});

function renderIndicator(overrides: Partial<typeof empty>) {
  server.use(mockRoute("GET /api/assets/accounts/isa-allowance", { ...empty, ...overrides }));
  return renderWithProviders(<IsaAllowanceIndicator />);
}

describe("IsaAllowanceIndicator", () => {
  it("renders nothing when byMember is empty", async () => {
    const { container, queryClient } = renderIndicator({});
    await waitFor(() =>
      expect(queryClient.getQueryState(queryKeys.isaAllowance)?.status).toBe("success")
    );
    expect(container.querySelector("[data-testid='isa-allowance-indicator']")).toBeNull();
  });

  it("renders one bar per member and shows the deadline line", async () => {
    renderIndicator({
      byMember: [member("m1", "Alice", 12400, 5600, 500), member("m2", "Bob", 14000, 9000, 750)],
    });
    expect(await screen.findByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByText(/Resets 6 April/i)).toBeInTheDocument();
  });

  it("derives the tax-year label from taxYearStart/taxYearEnd", async () => {
    renderIndicator({
      taxYearStart: "2027-04-06",
      taxYearEnd: "2028-04-05",
      byMember: [member("m1", "Alice", 1000, 500, 100)],
    });
    expect(await screen.findByText(/ISA allowance · 2027\/28 tax year/)).toBeInTheDocument();
  });

  it("renders a single nudge for the most-over member", async () => {
    renderIndicator({
      byMember: [member("m1", "Alice", 12000, 9000, 750), member("m2", "Bob", 14000, 12000, 1000)],
    });
    const nudgeEl = await screen.findByText(/Bob's planned contributions/);
    expect(nudgeEl.textContent).toContain("£26,000");
    expect(nudgeEl.textContent).toContain("£6,000 over");
  });
});
