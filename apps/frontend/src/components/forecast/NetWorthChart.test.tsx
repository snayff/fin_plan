import { describe, it, expect } from "bun:test";
import { renderWithProviders } from "@/test/helpers/render";
import { screen } from "@testing-library/react";
import { NetWorthChart } from "./NetWorthChart";
import type { NetWorthPoint } from "@finplan/shared";

const mockData: NetWorthPoint[] = [
  { year: 2026, nominal: 50000, real: 50000 },
  { year: 2027, nominal: 55000, real: 53658 },
  { year: 2028, nominal: 60000, real: 57100 },
];

const mockRetirementMarkers = [{ year: 2027, name: "Alice" }];

const renderChart = (data: NetWorthPoint[], retirementMarkers: typeof mockRetirementMarkers = []) =>
  renderWithProviders(<NetWorthChart data={data} retirementMarkers={retirementMarkers} />, {
    initialEntries: ["/forecast"],
  });

describe("NetWorthChart", () => {
  it("renders the stat row with today and horizon-end values", () => {
    renderChart(mockData, mockRetirementMarkers);
    expect(screen.getByText(/today/i)).toBeTruthy();
  });

  it.each([
    ["data is empty", []],
    [
      "all nominal values are zero",
      [
        { year: 2026, nominal: 0, real: 0 },
        { year: 2027, nominal: 0, real: 0 },
      ],
    ],
  ])("shows the empty-assets note when %s", (_label, data) => {
    renderChart(data);
    expect(screen.getByText(/add assets/i)).toBeTruthy();
  });
});
