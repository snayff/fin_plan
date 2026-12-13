import { describe, it, expect } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import HelpPage from "./HelpPage";

// The first glossary entry alphabetically is "Amortised (÷12)" — the default.
describe("HelpPage", () => {
  it.each([
    ["the first glossary entry by default", "", "Amortised (÷12)"],
    ["a glossary entry from ?entry=", "?entry=waterfall", "Waterfall"],
    ["a concept entry from ?entry=", "?entry=amortisation", "Amortisation (÷12, ÷3, × 52/12)"],
    ["the default entry for an unknown ?entry=", "?entry=unknown-id", "Amortised (÷12)"],
  ])("renders the sidebar and selects %s", (_label, search, heading) => {
    renderWithProviders(<HelpPage />, { initialEntries: [`/help${search}`] });
    expect(screen.getByText("Glossary")).toBeTruthy();
    expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
  });
});
