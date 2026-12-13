import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { ForecastSectionNavigator, type ForecastSection } from "./ForecastSectionNavigator";

describe("ForecastSectionNavigator", () => {
  it("renders Cashflow and Growth entries in a labelled nav, marking the selected one", () => {
    render(<ForecastSectionNavigator selected="growth" onSelect={() => {}} />);
    expect(screen.getByRole("navigation", { name: /forecast sections/i })).toBeTruthy();
    const current = (name: RegExp) =>
      screen.getByRole("button", { name }).getAttribute("aria-current");
    expect(current(/growth/i)).toBe("true");
    expect(current(/cashflow/i)).toBeNull();
  });

  it("calls onSelect when an entry is clicked", () => {
    const handler = mock((section: ForecastSection) => section);
    render(<ForecastSectionNavigator selected="cashflow" onSelect={handler} />);
    fireEvent.click(screen.getByRole("button", { name: /growth/i }));
    expect(handler).toHaveBeenCalledWith("growth");
  });
});
