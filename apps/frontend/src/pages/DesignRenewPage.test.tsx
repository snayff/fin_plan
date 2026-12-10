import { describe, it, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import DesignRenewPage from "./DesignRenewPage";

// The showcase renders real components standalone, as the dev route mounts it:
// outside the app router and before auth. MSW fails any request, so this also
// proves the page makes none (one would 401 and redirect to /login).
describe("DesignRenewPage", () => {
  it("renders the real components without a router, auth or network", () => {
    render(<DesignRenewPage />);
    expect(screen.getByRole("navigation", { name: "Waterfall items" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeTruthy();
    expect(screen.getAllByRole("status", { name: "Loading…" }).length).toBeGreaterThan(0);
  });

  it("every sidebar link points at a section on the page", () => {
    const { container } = render(<DesignRenewPage />);
    const nav = screen.getByRole("navigation", { name: "Showcase sections" });
    const anchors = Array.from(nav.querySelectorAll("a[href^='#']")).map((a) =>
      a.getAttribute("href")!.slice(1)
    );
    expect(anchors.length).toBeGreaterThan(0);
    const missing = anchors.filter((id) => !container.querySelector(`[id="${id}"]`));
    expect(missing).toEqual([]);
  });
});
