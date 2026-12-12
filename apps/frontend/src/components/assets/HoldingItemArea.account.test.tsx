import { describe, it, expect } from "bun:test";
import { screen, waitFor } from "@testing-library/react";
import type { AccountItem, IsaMemberPosition } from "@finplan/shared";
import { HoldingItemArea } from "./HoldingItemArea";
import { renderWithProviders } from "@/test/helpers/render";
import { server } from "@/test/msw/server";
import { mockRoute } from "@/test/msw/contract";
import { isaAllowanceFixture } from "@/test/msw/fixtures";

const NOW = new Date().toISOString();

function isaAllowance(byMember: IsaMemberPosition[]) {
  return {
    ...isaAllowanceFixture,
    taxYearStart: "2026-04-06",
    taxYearEnd: "2027-04-05",
    daysRemaining: 200,
    annualLimit: 20000,
    byMember,
  };
}

function isaAccount(o: Partial<AccountItem> & { id: string; name: string }): AccountItem {
  return {
    householdId: "h1",
    memberId: null,
    type: "Savings",
    growthRatePct: null,
    monthlyContributionLimit: null,
    isISA: true,
    isaYearContribution: 0,
    isCashflowLinked: false,
    lastReviewedAt: NOW,
    disposedAt: null,
    disposalAccountId: null,
    createdAt: NOW,
    updatedAt: NOW,
    balances: [],
    linkedItems: [],
    currentBalance: 0,
    currentBalanceDate: null,
    monthlyContribution: 0,
    spareMonthly: null,
    isOverCap: false,
    hasSpareCapacityNudge: false,
    higherRateTarget: null,
    effectiveGrowthRatePct: null,
    ...o,
  };
}

const alice: IsaMemberPosition = {
  memberId: "m1",
  name: "Alice",
  used: 5000,
  forecast: 0,
  forecastedYearTotal: 5000,
  monthlyPlanned: 0,
  estimatedFlag: false,
};

describe("HoldingItemArea (accounts) — Savings ISA indicator", () => {
  it("mounts the IsaAllowanceIndicator below the account list for Savings", async () => {
    server.use(
      mockRoute("GET /api/assets/accounts/isa-allowance", isaAllowance([alice])),
      mockRoute("GET /api/assets/accounts/:type", [])
    );
    renderWithProviders(<HoldingItemArea kind="account" type="Savings" />);
    expect(await screen.findByTestId("isa-allowance-indicator")).toBeInTheDocument();
  });

  it("does not mount the indicator for non-Savings types", async () => {
    server.use(
      mockRoute("GET /api/assets/accounts/isa-allowance", isaAllowance([alice])),
      mockRoute("GET /api/assets/accounts/:type", [])
    );
    renderWithProviders(<HoldingItemArea kind="account" type="Current" />);
    await waitFor(() => expect(screen.queryByTestId("isa-allowance-indicator")).toBeNull());
  });

  it("shows amber dot on an ISA row whose member is forecast over the cap", async () => {
    const accounts = [
      isaAccount({
        id: "a1",
        name: "Bob ISA",
        memberId: "m2",
        isaYearContribution: 14000,
        currentBalance: 14000,
      }),
    ];
    server.use(
      mockRoute(
        "GET /api/assets/accounts/isa-allowance",
        isaAllowance([
          {
            memberId: "m2",
            name: "Bob",
            used: 14000,
            forecast: 9000,
            forecastedYearTotal: 23000,
            monthlyPlanned: 750,
            estimatedFlag: false,
          },
        ])
      ),
      mockRoute("GET /api/assets/accounts/:type", accounts)
    );
    renderWithProviders(<HoldingItemArea kind="account" type="Savings" />);
    expect(await screen.findByTestId("account-row-dot-a1")).toBeInTheDocument();
  });

  it("does not show amber dot on an ISA row whose member is within the forecast cap", async () => {
    const accounts = [
      isaAccount({
        id: "a2",
        name: "Alice ISA",
        memberId: "m1",
        isaYearContribution: 5000,
        currentBalance: 5000,
      }),
    ];
    server.use(
      mockRoute(
        "GET /api/assets/accounts/isa-allowance",
        isaAllowance([{ ...alice, forecast: 3000, forecastedYearTotal: 8000, monthlyPlanned: 250 }])
      ),
      mockRoute("GET /api/assets/accounts/:type", accounts)
    );
    renderWithProviders(<HoldingItemArea kind="account" type="Savings" />);
    // Row renders (account list loads) but no amber dot
    await screen.findByText("Alice ISA");
    await waitFor(() => expect(screen.queryByTestId("account-row-dot-a2")).toBeNull());
  });
});
