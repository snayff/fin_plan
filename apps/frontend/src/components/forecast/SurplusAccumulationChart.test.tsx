import { describe, it, expect } from "bun:test";
import { renderWithProviders } from "@/test/helpers/render";
import { screen } from "@testing-library/react";
import { SurplusAccumulationChart } from "./SurplusAccumulationChart";

const renderChart = (cumulative: number[]) =>
  renderWithProviders(
    <SurplusAccumulationChart
      data={cumulative.map((c, i) => ({ year: 2026 + i, cumulative: c }))}
    />,
    { initialEntries: ["/forecast"] }
  );

describe("SurplusAccumulationChart", () => {
  it("renders the section heading and the stat row", () => {
    renderChart([0, 12000, 24000]);
    expect(screen.getByText(/surplus accumulation/i)).toBeTruthy();
    expect(screen.getByText(/today/i)).toBeTruthy();
  });

  it.each([
    ["all values are zero", [0, 0]],
    ["there are fewer than 2 data points", [5000]],
  ])("shows the empty-assets note when %s", (_label, cumulative) => {
    renderChart(cumulative);
    expect(screen.getByText(/complete your waterfall plan/i)).toBeTruthy();
  });
});
