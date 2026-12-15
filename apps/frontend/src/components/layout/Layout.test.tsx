import { describe, it, expect, mock, afterEach } from "bun:test";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/helpers/render";
import Layout from "./Layout";
import { useAuthStore } from "@/stores/authStore";

let showBanner = false;
mock.module("@/hooks/useStaleDataBanner", () => ({
  useStaleDataBanner: () => ({ showBanner, erroredAt: showBanner ? new Date() : null }),
}));

const originalMatchMedia = window.matchMedia;
function setViewport(mobile: boolean) {
  window.matchMedia = (query: string) =>
    ({
      matches: mobile,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
}

afterEach(() => {
  showBanner = false;
  window.matchMedia = originalMatchMedia;
});

function renderLayout(path = "/overview") {
  useAuthStore.setState({
    user: { id: "1", name: "Test", email: "t@test.com" } as any,
    accessToken: "tok",
    isAuthenticated: true,
    authStatus: "authenticated",
  } as any);
  return renderWithProviders(
    <Layout>
      <div>content</div>
    </Layout>,
    { initialEntries: [path] }
  );
}

describe("TopNav", () => {
  it("renders the nav items in two separated groups, a Help link, the avatar, and no Settings link", () => {
    renderLayout();
    for (const name of [
      /overview/i,
      /income/i,
      /committed/i,
      /discretionary/i,
      /surplus/i,
      /goals/i,
      /gifts/i,
    ]) {
      expect(screen.getByRole("link", { name })).toBeTruthy();
    }
    expect(screen.queryByRole("link", { name: /settings/i })).toBeNull();
    expect(screen.getAllByRole("separator")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Help" }).getAttribute("href")).toContain("/help");
    expect(screen.getByRole("button", { name: /profile menu/i })).toBeTruthy();
  });

  it("marks the active route with aria-current", () => {
    renderLayout("/income");
    expect(screen.getByRole("link", { name: /income/i }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: /overview/i }).getAttribute("aria-current")).toBeNull();
  });

  it("shows StaleDataBanner when showBanner is true", () => {
    showBanner = true;
    renderLayout();
    expect(screen.getByText(/couldn't sync/i)).toBeTruthy();
  });
});

describe("mobile search trigger", () => {
  it("shows a 44px search button in the mobile header that opens the palette", async () => {
    setViewport(true);
    const user = userEvent.setup();
    renderLayout();

    const trigger = screen.getByRole("button", { name: "Search" });
    // Hidden from lg up, where the desktop nav's trigger takes over.
    expect(trigger.className).toContain("lg:hidden");
    expect(trigger.className).toContain("h-11");
    expect(trigger.className).toContain("w-11");
    expect(screen.queryByRole("combobox")).toBeNull();

    await user.click(trigger);
    expect(await screen.findByRole("combobox")).toBeTruthy();
  });

  it("keeps the desktop search trigger", () => {
    setViewport(false);
    renderLayout();
    expect(screen.getByRole("button", { name: "Search (Ctrl+K)" })).toBeTruthy();
  });
});
