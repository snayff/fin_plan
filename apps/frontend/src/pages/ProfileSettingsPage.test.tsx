import { describe, it, expect, mock } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { mockApi } from "@/test/mockApi";
import ProfileSettingsPage from "./ProfileSettingsPage";

function useAuthStoreMock(selector: (state: unknown) => unknown) {
  return selector({
    user: { id: "u1", name: "Jane Smith", email: "jane@example.com", activeHouseholdId: "h1" },
    accessToken: "t",
    setUser: () => {},
  });
}
// Stub setState so the global afterEach teardown in setup.ts doesn't throw
useAuthStoreMock.setState = () => {};

mock.module("@/stores/authStore", () => ({ useAuthStore: useAuthStoreMock }));

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({
    data: { showPence: false },
    isLoading: false,
    isError: false,
    refetch: () => {},
  }),
  useUpdateSettings: () => ({ mutate: () => {}, mutateAsync: async () => ({}), isPending: false }),
  useSecurityActivity: () => ({
    data: { pages: [{ entries: [], nextCursor: null }] },
    isLoading: false,
    isError: false,
    fetchNextPage: () => {},
    hasNextPage: false,
    isFetchingNextPage: false,
  }),
}));

mockApi({ "PATCH /api/auth/me": { name: "Jane Smith" } });

describe("ProfileSettingsPage", () => {
  it("renders the Profile title, nav items and right-panel sections", () => {
    renderWithProviders(<ProfileSettingsPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Profile");
    const sections = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    for (const name of ["Account", "Display", "Security activity"]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
      expect(sections).toContain(name);
    }
  });
});
