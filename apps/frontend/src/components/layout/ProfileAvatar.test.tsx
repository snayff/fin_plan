import { describe, it, expect, mock } from "bun:test";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { ProfileAvatar } from "./ProfileAvatar";

const mockState = {
  user: { name: "Jane Smith", email: "jane@example.com", id: "u1", activeHouseholdId: "h1" },
  logout: async () => {},
};

function useAuthStoreMock(selector: (state: unknown) => unknown) {
  return selector(mockState);
}
// Stub setState so the global afterEach teardown in setup.ts doesn't throw
useAuthStoreMock.setState = () => {};

mock.module("@/stores/authStore", () => ({ useAuthStore: useAuthStoreMock }));

const renderTrigger = () => {
  renderWithProviders(<ProfileAvatar />);
  return screen.getByRole("button", { name: /profile menu/i });
};

describe("ProfileAvatar", () => {
  it("renders initials that are included in its accessible name (WCAG 2.5.3 label in name)", () => {
    const trigger = renderTrigger();
    expect(trigger.textContent).toBe("JS");
    expect(trigger.getAttribute("aria-label") ?? "").toContain("JS");
  });

  it("opens a right-anchored dropdown on click and closes it on Escape", () => {
    fireEvent.click(renderTrigger());
    expect(screen.getByText("Jane Smith")).toBeTruthy();
    expect(screen.getByText("jane@example.com")).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /profile settings/i })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /sign out/i })).toBeTruthy();
    expect(screen.getByRole("menu").className).toContain("right-0");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Jane Smith")).toBeNull();
  });
});
