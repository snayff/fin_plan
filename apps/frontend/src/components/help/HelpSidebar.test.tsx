import { describe, it, expect } from "bun:test";
import { screen, fireEvent, waitForElementToBeRemoved } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { HelpSidebar } from "./HelpSidebar";

function renderSidebar(selectedId = "waterfall", onSelect = () => {}) {
  return renderWithProviders(<HelpSidebar selectedId={selectedId} onSelect={onSelect} />, {
    initialEntries: ["/help"],
  });
}

describe("HelpSidebar", () => {
  it("renders sections, glossary and concept entries, the coming-soon manual, and marks the selection", () => {
    renderSidebar("waterfall");
    for (const text of [
      "Glossary",
      "Concepts",
      "Waterfall",
      "Surplus",
      "ISA Allowance",
      "Period",
      "Staleness",
      "The Waterfall",
      "Amortisation (÷12, ÷3, × 52/12)",
      "User Manual",
      "Coming soon",
    ]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(
      screen.getAllByRole("button").find((btn) => btn.getAttribute("aria-current") === "true")
    ).toBeTruthy();
  });

  it("filters entries by search query", async () => {
    renderSidebar();
    fireEvent.change(screen.getByPlaceholderText("Search…"), { target: { value: "ISA" } });
    // The list filters once the search debounce settles.
    await waitForElementToBeRemoved(() => screen.queryByText("Surplus"));
    expect(screen.getByText("ISA")).toBeTruthy();
  });

  it("shows no results state when search has no matches", async () => {
    renderSidebar();
    fireEvent.change(screen.getByPlaceholderText("Search…"), { target: { value: "xyznotfound" } });
    expect(await screen.findByText(/no results/i)).toBeTruthy();
  });
});
