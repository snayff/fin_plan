import { describe, it, expect, mock } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { SettingsRightPanel } from "./SettingsRightPanel";
import { SettingsSection } from "./SettingsSection";

describe("SettingsRightPanel", () => {
  it("renders a sticky titled header, children in the body, and exposes scrollToSection via ref", () => {
    const ref = { current: null as any };
    renderWithProviders(
      <SettingsRightPanel
        ref={ref}
        title="Profile"
        activeId="account"
        onActiveChange={mock(() => {})}
      >
        <SettingsSection id="account" title="Account">
          content A
        </SettingsSection>
        <SettingsSection id="display" title="Display">
          content B
        </SettingsSection>
      </SettingsRightPanel>
    );
    const header = screen.getByRole("heading", { level: 2 });
    expect(header.textContent).toBe("Profile");
    expect(header.closest(".sticky")).toBeTruthy();
    expect(screen.getByText("content A")).toBeTruthy();
    expect(screen.getByText("content B")).toBeTruthy();
    expect(typeof ref.current?.scrollToSection).toBe("function");
  });
});
