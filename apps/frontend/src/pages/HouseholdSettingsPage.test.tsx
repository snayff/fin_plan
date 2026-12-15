import { describe, it, expect, mock, afterEach, beforeEach } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import HouseholdSettingsPage from "./HouseholdSettingsPage";

let role: "owner" | "admin" | "member" = "owner";

const useAuthStore = (selector: (state: unknown) => unknown) =>
  selector({
    user: { id: "u1", name: "Jane", email: "jane@example.com", activeHouseholdId: "h1" },
    accessToken: "t",
    setUser: () => {},
  });
// Setup teardown in setup.ts calls useAuthStore.setState — attach a no-op so it doesn't throw
useAuthStore.setState = () => {};
mock.module("@/stores/authStore", () => ({ useAuthStore }));

const mutation = () => ({ mutate: () => {}, mutateAsync: async () => ({}), isPending: false });
mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({
    data: { surplusBenchmarkPct: 10 },
    isLoading: false,
    isError: false,
    refetch: () => {},
  }),
  useUpdateSettings: mutation,
  useHouseholdDetails: () => ({
    data: {
      id: "h1",
      name: "Smith household",
      memberProfiles: [{ userId: "u1", id: "m1", role, name: "Jane" }],
      invites: [],
    },
    isLoading: false,
  }),
  useRenameHousehold: mutation,
}));

beforeEach(() => {
  role = "owner";
});

describe("HouseholdSettingsPage role-based visibility", () => {
  it.each([
    ["owner", ["Data", "Growth rates", "Audit log"], []],
    ["admin", ["Growth rates", "Audit log"], ["Data"]],
    ["member", [], ["Data", "Growth rates", "Audit log"]],
  ] as const)("%s sees %p and not %p", (r, visible, hidden) => {
    role = r;
    renderWithProviders(<HouseholdSettingsPage />);
    for (const name of visible) expect(screen.getByRole("button", { name })).toBeTruthy();
    for (const name of hidden) expect(screen.queryByRole("button", { name })).toBeNull();
  });

  it("shows household name inline in the page header heading", () => {
    renderWithProviders(<HouseholdSettingsPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Smith household");
  });
});

describe("HouseholdSettingsPage on mobile", () => {
  const originalMatchMedia = window.matchMedia;
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it("soft-blocks the page with the desktop-only notice", () => {
    window.matchMedia = (query: string): MediaQueryList =>
      ({
        matches: true,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList;
    renderWithProviders(<HouseholdSettingsPage />);
    const notice = screen.getByTestId("mobile-unsupported-notice");
    expect(notice.getAttribute("data-page-name")).toBe("Household Settings");
    expect(screen.queryByRole("button", { name: "Data" })).toBeNull();
  });
});
