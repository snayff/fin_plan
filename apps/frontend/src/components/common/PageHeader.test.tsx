import { describe, it, expect, mock, afterEach } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { expectNoA11yViolations } from "@/test/helpers/axe";
import { PageHeader } from "./PageHeader";

mock.module("@/hooks/useAnimatedValue", () => ({
  useAnimatedValue: (target: number) => target,
}));

const heading = () => screen.getByRole("heading", { level: 1 });

describe("PageHeader", () => {
  it("renders the title uppercase with heading typography and the default page-accent colour", () => {
    renderWithProviders(<PageHeader title="Income" />);
    expect(heading().textContent).toBe("Income");
    for (const cls of [
      "uppercase",
      "text-page-accent",
      "font-heading",
      "font-bold",
      "tracking-tier",
      "text-lg",
    ]) {
      expect(heading().className).toContain(cls);
    }
  });

  it("applies custom colour class", () => {
    renderWithProviders(<PageHeader title="Income" colorClass="text-tier-income" />);
    expect(heading().className).toContain("text-tier-income");
    expect(heading().className).not.toContain("text-page-accent");
  });

  it("renders total when provided", () => {
    renderWithProviders(
      <PageHeader title="Income" total={3500} totalColorClass="text-tier-income" />
    );
    expect(screen.getByText("£3,500")).toBeTruthy();
  });

  it.each([
    ["not provided", undefined],
    ["null", null],
  ])("omits total when %s", (_label, total) => {
    renderWithProviders(<PageHeader title="Income" total={total} />);
    expect(screen.queryByText(/£/)).toBeNull();
  });

  it("renders context name and separator inside heading only when contextName is provided", () => {
    const { unmount } = renderWithProviders(<PageHeader title="Household" />);
    expect(heading().textContent).not.toContain("/");
    unmount();
    renderWithProviders(<PageHeader title="Household" contextName="Smith household" />);
    expect(heading().textContent).toContain("Household");
    expect(heading().textContent).toContain("/");
    expect(heading().textContent).toContain("Smith household");
  });

  it("has no serious or critical a11y violations", async () => {
    const { container } = renderWithProviders(<PageHeader title="Income" />);
    await expectNoA11yViolations(container);
  });

  describe("mobile back button (onBack slot)", () => {
    const originalMatchMedia = window.matchMedia;
    afterEach(() => {
      window.matchMedia = originalMatchMedia;
    });

    it.each([
      ["mobile with onBack", true, true, true],
      ["desktop with onBack", false, true, false],
      ["mobile without onBack", true, false, false],
    ])("%s: renders back button = %p", (_label, mobile, withBack, shown) => {
      window.matchMedia = (media: string) =>
        ({
          matches: mobile,
          media,
          onchange: null,
          addEventListener: () => {},
          removeEventListener: () => {},
          addListener: () => {},
          removeListener: () => {},
          dispatchEvent: () => false,
        }) as unknown as MediaQueryList;
      renderWithProviders(<PageHeader title="Income" onBack={withBack ? () => {} : undefined} />);
      expect(screen.queryByRole("button", { name: /back/i }) !== null).toBe(shown);
    });
  });
});
