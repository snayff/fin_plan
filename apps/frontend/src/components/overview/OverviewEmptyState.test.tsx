import { describe, it, expect } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import OverviewEmptyState from "./OverviewEmptyState";

describe("OverviewEmptyState", () => {
  it("renders a ghosted cascade of four tier labels and a CTA to /waterfall", () => {
    renderWithProviders(<OverviewEmptyState />);
    // getAllByText: a label may appear in more than one element.
    for (const label of [/^income$/i, /^committed spend$/i, /^discretionary$/i, /^surplus$/i]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    const cta = screen.getByRole("link", { name: /build your waterfall/i });
    expect(cta.getAttribute("href")).toBe("/waterfall");
  });
});
