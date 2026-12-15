import { describe, it, expect, mock } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import type { SecurityActivityEntry } from "@finplan/shared";

let entries: SecurityActivityEntry[] = [];

mock.module("@/hooks/useSettings", () => ({
  useSecurityActivity: () => ({
    data: { pages: [{ entries, nextCursor: null }] },
    isLoading: false,
    isError: false,
    fetchNextPage: mock(() => {}),
    hasNextPage: false,
    isFetchingNextPage: false,
  }),
}));

const { SecurityActivitySection } = await import("./SecurityActivitySection");

function renderWith(action: string, metadata: SecurityActivityEntry["metadata"] = null) {
  entries = [{ id: "sa-1", action, createdAt: "2025-01-01T00:00:00.000Z", metadata }];
  renderWithProviders(<SecurityActivitySection />);
}

describe("SecurityActivitySection", () => {
  it.each([
    ["LOGIN_SUCCESS", null, "Signed in"],
    [
      "UPDATE_PROFILE",
      { before: { name: "Old" }, after: { name: "New" } },
      "Name changed from Old to New",
    ],
  ])("renders %s entries", (action, metadata, text) => {
    renderWith(action, metadata);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("renders 'Sign-in attempt failed' for LOGIN_FAILED and does not leak email metadata", () => {
    renderWith("LOGIN_FAILED", { email: "secret@example.com" });
    expect(screen.getByText("Sign-in attempt failed")).toBeTruthy();
    expect(screen.queryByText("secret@example.com")).toBeNull();
  });

  it("shows 'No recent activity' and the 180-day footer note when entries are empty", () => {
    entries = [];
    renderWithProviders(<SecurityActivitySection />);
    expect(screen.getByText("No recent activity")).toBeTruthy();
    expect(screen.getByText("Entries older than 180 days are automatically removed.")).toBeTruthy();
  });
});
