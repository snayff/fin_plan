import { describe, it, expect, mock } from "bun:test";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { SettingsLeftPanel } from "./SettingsLeftPanel";

type Props = React.ComponentProps<typeof SettingsLeftPanel>;

const renderPanel = (o: Partial<Props> = {}) =>
  renderWithProviders(
    <SettingsLeftPanel
      title="Profile"
      activeId="account"
      items={[
        { id: "account", label: "Account" },
        { id: "display", label: "Display" },
      ]}
      onNavClick={() => {}}
      {...o}
    />
  );

describe("SettingsLeftPanel", () => {
  it("renders the title, sub-label and flat items when no group keys are present", () => {
    renderPanel({ subLabel: "Your personal preferences" });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Profile");
    expect(screen.getByText("Your personal preferences")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Account" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Display" })).toBeTruthy();
  });

  it("renders group headers when items carry a group key", () => {
    renderPanel({
      activeId: "details",
      items: [
        { id: "details", label: "Details", group: "General" },
        { id: "members", label: "Members & invites", group: "General" },
        { id: "surplus", label: "Surplus benchmark", group: "Financial" },
      ],
    });
    expect(screen.getByText("General")).toBeTruthy();
    expect(screen.getByText("Financial")).toBeTruthy();
  });

  it("applies indicator-pattern classes to the active item and aria-current", () => {
    renderPanel({ activeId: "display" });
    const active = screen.getByRole("button", { name: "Display" });
    expect(active.getAttribute("aria-current")).toBe("true");
    expect(active.className).toContain("text-page-accent");
    // The accent indicator is the shared LeftNavButton's inner bar.
    const indicator = active.querySelector(".border-l-2");
    expect(indicator?.className).toContain("border-page-accent");
    expect(indicator?.className).toContain("bg-page-accent/14");
  });

  it("calls onNavClick with the clicked id", () => {
    const onNavClick = mock(() => {});
    renderPanel({ onNavClick });
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    expect(onNavClick).toHaveBeenCalledWith("display");
  });
});
