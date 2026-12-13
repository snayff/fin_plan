import { describe, it, expect, mock, beforeEach } from "bun:test";
import { renderWithProviders } from "@/test/helpers/render";
import { fireEvent, screen } from "@testing-library/react";
import { expectNoA11yViolations } from "@/test/helpers/axe";
import SurplusPage from "./SurplusPage";

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: { surplusBenchmarkPct: 10 } }),
  useUpdateSettings: () => ({ mutate: () => {}, isPending: false }),
}));

const summary = (income: number, committed: number, disc: number, savings: number) => {
  const amount = income - committed - 500 - disc;
  return {
    income: { total: income },
    committed: { monthlyTotal: committed, monthlyAvg12: income ? 500 : 0 },
    discretionary: { total: disc, savings: { total: savings } },
    surplus: { amount, percentOfIncome: income ? (amount / income) * 100 : 0 },
  };
};

const healthy = { isLoading: false, isError: false, data: summary(4000, 1000, 800, 300) };
let summaryQuery: Record<string, unknown> = healthy;

mock.module("@/hooks/useWaterfall", () => ({
  useWaterfallSummary: () => summaryQuery,
}));

const renderPage = () => renderWithProviders(<SurplusPage />, { initialEntries: ["/surplus"] });

beforeEach(() => {
  summaryQuery = healthy;
});

describe("SurplusPage", () => {
  it("renders the surplus amount, the waterfall breakdown and the right-panel message", () => {
    renderPage();
    expect(screen.getByTestId("surplus-page").getAttribute("data-page")).toBe("surplus");
    expect(screen.getAllByText(/1,700/).length).toBeGreaterThan(0);
    for (const tier of [/income/i, /committed/i, /discretionary/i]) {
      expect(screen.getAllByText(tier).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByText(/at the end of each month/i).length).toBeGreaterThan(0);
  });

  it("shows discretionary as the savings-inclusive total, not double-counted", () => {
    renderPage();
    // discretionary.total (800) already includes savings.total (300).
    // Adding them would render 1,100 — guard against regression of that bug.
    expect(screen.queryByText(/1,100/)).toBeNull();
    expect(screen.getAllByText(/£800/).length).toBeGreaterThan(0);
  });

  it("has no serious/critical axe violations", async () => {
    const { container } = renderPage();
    await expectNoA11yViolations(container);
  });
});

describe("SurplusPage — benchmark warning", () => {
  it.each([
    ["is above threshold", summary(4000, 1000, 800, 300), false],
    ["is below threshold", summary(4000, 3000, 800, 0), true],
    ["has zero income", summary(0, 0, 0, 0), false],
  ])("when surplus %s: shown = %p", (_label, data, shown) => {
    summaryQuery = { isLoading: false, data };
    renderPage();
    expect(screen.queryByTestId("surplus-benchmark-warning") !== null).toBe(shown);
  });
});

describe("SurplusPage — loading and error states", () => {
  it("shows loading skeletons, not a blank page, while the summary loads", () => {
    summaryQuery = { isLoading: true, isError: false, data: undefined, refetch: () => {} };
    renderPage();
    expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBe(2);
    expect(screen.getByRole("heading", { name: "Monthly surplus" })).toBeTruthy();
  });

  it("shows an error with Retry when the summary fails", () => {
    const refetch = mock(() => {});
    summaryQuery = { isLoading: false, isError: true, data: undefined, refetch };
    renderPage();
    expect(screen.getAllByText("Couldn't load your surplus.").length).toBe(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[0]!);
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
