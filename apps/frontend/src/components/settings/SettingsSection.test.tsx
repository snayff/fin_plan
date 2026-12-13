import { describe, it, expect } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { SettingsSection } from "./SettingsSection";

describe("SettingsSection", () => {
  it("renders the styled title, optional description and data-section-id for scroll-spy", () => {
    const { container } = renderWithProviders(
      <SettingsSection id="surplus" title="Surplus benchmark" description="Your account details.">
        <p>body</p>
      </SettingsSection>
    );
    const h = screen.getByRole("heading", { level: 3 });
    expect(h.textContent).toBe("Surplus benchmark");
    expect(h.className).toContain("uppercase");
    expect(h.className).toContain("font-heading");
    expect(h.className).toContain("text-page-accent");
    expect(screen.getByText("Your account details.")).toBeTruthy();
    expect(container.querySelector('[data-section-id="surplus"]')).toBeTruthy();
  });
});
