import { describe, it, expect, mock } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import OverviewPage from "./OverviewPage";

mock.module("@/hooks/useWaterfall", () => ({
  useWaterfallSummary: () => ({
    data: undefined,
    isLoading: false,
    isError: true,
    refetch: () => {},
  }),
  useFinancialSummary: () => ({
    data: undefined,
    isLoading: false,
    isError: true,
    refetch: () => {},
  }),
  useEndIncome: () => ({ mutate: () => {}, isPending: false }),
}));
mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: undefined }),
}));

describe("OverviewPage", () => {
  it("shows PanelError when waterfallSummary query fails with no data", () => {
    renderWithProviders(<OverviewPage />);
    expect(screen.getByText("Failed to load")).toBeTruthy();
  });

  it("shows Overview heading in live mode", () => {
    renderWithProviders(<OverviewPage />);
    expect(screen.getByText("Overview")).toBeTruthy();
  });

  it("shows financial summary panel", () => {
    renderWithProviders(<OverviewPage />);
    expect(screen.getByTestId("financial-summary-panel")).toBeTruthy();
  });
});
