import { describe, it, expect, mock } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createQueryClient } from "@/lib/queryClient";
import { createTestQueryClient, renderWithProviders } from "@/test/helpers/render";
import { mockApi } from "@/test/mockApi";
import { HouseholdSwitcher } from "./HouseholdSwitcher";

function useAuthStoreMock(selector: (state: unknown) => unknown) {
  return selector({
    user: { id: "u1", activeHouseholdId: "h1", name: "Jane", email: "jane@example.com" },
    accessToken: "token",
    setUser: () => {},
  });
}
// Stub setState so the global afterEach teardown in setup.ts doesn't throw
useAuthStoreMock.setState = () => {};
// The household-context refresh reads the token and setter imperatively.
useAuthStoreMock.getState = () => ({ accessToken: "token", setUser: () => {} });

mock.module("@/stores/authStore", () => ({ useAuthStore: useAuthStoreMock }));

const api = mockApi({
  "GET /api/households": [
    { household: { id: "h1", name: "Smith household" } },
    { household: { id: "h2", name: "Parents" } },
  ],
});

/** Render and open the menu once the active household has loaded. */
async function openMenu(queryClient = createTestQueryClient()) {
  renderWithProviders(<HouseholdSwitcher />, { queryClient });
  fireEvent.click(await screen.findByRole("button", { name: /smith household/i }));
  return queryClient;
}

describe("HouseholdSwitcher dropdown", () => {
  it("shows a right-anchored menu with household and action groups when open", async () => {
    await openMenu();
    expect(await screen.findByText(/switch household/i)).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /^smith household/i })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /^parents/i })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /household settings/i })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /create new household/i })).toBeTruthy();
    expect(screen.getByRole("menu").className).toContain("right-0");
  });

  it("drops cached query data from the previous household when switching", async () => {
    // Default gcTime, so the seeded (unobserved) data stays cached unless the switch drops it.
    const qc = createQueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(["accounts"], [{ id: "ac1", name: "Old account" }]);
    qc.setQueryData(["waterfall", "summary"], { surplus: 100 });

    await openMenu(qc);
    fireEvent.click(await screen.findByRole("menuitem", { name: /^parents/i }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith("POST /api/households/:id/switch", { params: { id: "h2" } });
      expect(qc.getQueryData(["accounts"])).toBeUndefined();
      expect(qc.getQueryData(["waterfall", "summary"])).toBeUndefined();
    });
  });
});
