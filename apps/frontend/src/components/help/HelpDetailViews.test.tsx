import { describe, it, expect } from "bun:test";
import { screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderWithProviders } from "@/test/helpers/render";
import { GlossaryPopoverProvider } from "./GlossaryPopoverContext";
import { GlossaryDetailView } from "./GlossaryDetailView";
import { ConceptDetailView } from "./ConceptDetailView";

const renderView = (view: ReactNode) =>
  renderWithProviders(<GlossaryPopoverProvider>{view}</GlossaryPopoverProvider>, {
    initialEntries: ["/help"],
  });

describe("GlossaryDetailView", () => {
  it("renders term heading, definition and Appears in metadata", () => {
    renderView(<GlossaryDetailView entryId="waterfall" onNavigate={() => {}} />);
    expect(screen.getByRole("heading", { name: "Waterfall" })).toBeTruthy();
    expect(screen.getByText(/income at the top/i)).toBeTruthy();
    expect(screen.getByText(/appears in/i)).toBeTruthy();
  });

  it("renders related concept links", () => {
    renderView(<GlossaryDetailView entryId="committed-spend" onNavigate={() => {}} />);
    expect(screen.getByText("The Waterfall")).toBeTruthy();
  });
});

describe("ConceptDetailView", () => {
  it("renders title, summary, Why it matters and a See this in finplan link when present", () => {
    renderView(<ConceptDetailView conceptId="waterfall" onNavigate={() => {}} />);
    expect(screen.getByRole("heading", { name: "The Waterfall" })).toBeTruthy();
    expect(screen.getByText(/income flows in at the top/i)).toBeTruthy();
    expect(screen.getByText(/why it matters/i)).toBeTruthy();
    expect(screen.getByText(/see this in finplan/i)).toBeTruthy();
  });

  it("omits See this in finplan link when not present", () => {
    renderView(<ConceptDetailView conceptId="net-worth" onNavigate={() => {}} />);
    expect(screen.queryByText(/see this in finplan/i)).toBeNull();
  });
});
