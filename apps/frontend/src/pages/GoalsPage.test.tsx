import { describe, it, expect } from "bun:test";
import { renderWithProviders } from "@/test/helpers/render";
import { screen } from "@testing-library/react";
import GoalsPage from "./GoalsPage";

describe("GoalsPage", () => {
  it("renders the planned-feature state and describes what Goals will do", () => {
    renderWithProviders(<GoalsPage />, { initialEntries: ["/goals"] });
    expect(screen.getByTestId("goals-page")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /goals/i })).toBeTruthy();
    // Honest "planned" messaging rather than a terse dead end.
    for (const text of [
      /^planned$/i,
      /goals are on the way/i,
      /set targets/i,
      /fund from surplus/i,
      /track progress/i,
    ]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
  });
});
