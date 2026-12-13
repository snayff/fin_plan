import { describe, it, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { IsaMemberBar } from "../IsaMemberBar";

const base = {
  memberId: "m1",
  name: "Alice",
  used: 12400,
  forecast: 5600,
  forecastedYearTotal: 18000,
  monthlyPlanned: 500,
  estimatedFlag: false,
};

function renderBar(pos: Partial<typeof base> = {}, showName = true) {
  return render(
    <IsaMemberBar
      pos={{ ...base, ...pos }}
      annualLimit={20000}
      showName={showName}
      showPence={false}
    />
  );
}

describe("IsaMemberBar", () => {
  it("renders used / remaining values and no limit marker when forecast is within cap", () => {
    const { container } = renderBar();
    expect(screen.getByText(/£12,400/)).toBeInTheDocument();
    expect(screen.getByText(/£2,000 remaining/)).toBeInTheDocument();
    expect(container.querySelector('[data-testid="limit-marker"]')).toBeNull();
  });

  it("renders the limit marker and amber meta when forecast exceeds cap", () => {
    renderBar({ forecast: 11000, forecastedYearTotal: 23400 });
    expect(screen.getByTestId("limit-marker")).toBeInTheDocument();
    expect(screen.getByText(/over.*limit/i)).toBeInTheDocument();
  });

  it.each([
    ["'(estimated)' when estimatedFlag is true", { estimatedFlag: true }, /\(estimated\)/i],
    [
      "past-tense over-allowance meta when used exceeds limit",
      { used: 21000, forecast: 0, forecastedYearTotal: 21000 },
      /£1,000 over allowance/i,
    ],
  ])("shows %s", (_label, pos, text) => {
    renderBar(pos);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("hides member name when showName=false", () => {
    renderBar({}, false);
    expect(screen.queryByText("Alice")).toBeNull();
  });
});
