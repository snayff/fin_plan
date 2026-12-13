import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { render, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { TwoPanelLayout } from "./TwoPanelLayout";
import { expectNoA11yViolations } from "@/test/helpers/axe";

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

beforeEach(() => setViewport(false));
afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

const left = <div data-testid="left">L</div>;
const right = <div data-testid="right">R</div>;

describe("TwoPanelLayout a11y", () => {
  it.each([
    ["with a right panel", right],
    ["when right is null", null],
  ])("has no serious or critical a11y violations %s", async (_label, rightPanel) => {
    const { container } = renderWithProviders(
      <TwoPanelLayout
        label="Income"
        left={left}
        right={rightPanel}
        rightPlaceholder="Select an item"
      />
    );
    await expectNoA11yViolations(container);
  });
});

describe("TwoPanelLayout responsive behaviour", () => {
  it.each([
    [
      "desktop renders both panels regardless of selectedKey",
      false,
      { selectedKey: null },
      true,
      true,
    ],
    ["mobile + selectedKey == null renders only left", true, { selectedKey: null }, true, false],
    [
      "mobile + selectedKey != null renders only right",
      true,
      { selectedKey: "some-id" },
      false,
      true,
    ],
    ["mobile with selectedKey omitted defaults to left-only", true, {}, true, false],
  ])("%s", (_label, mobile, props, showsLeft, showsRight) => {
    setViewport(mobile);
    render(<TwoPanelLayout label="Income" left={left} right={right} {...props} />);
    expect(screen.queryByTestId("left") !== null).toBe(showsLeft);
    expect(screen.queryByTestId("right") !== null).toBe(showsRight);
  });

  it("mobile + selectedKey != null but right is null: shows placeholder", () => {
    setViewport(true);
    render(
      <TwoPanelLayout
        label="Income"
        left={left}
        right={null}
        selectedKey="some-id"
        rightPlaceholder="Pick something"
      />
    );
    expect(screen.getByText("Pick something")).toBeInTheDocument();
  });
});

describe("TwoPanelLayout landmarks", () => {
  it("names both panels from the page label, adds no <main>, and skip-links to the detail panel", () => {
    const { container } = render(<TwoPanelLayout label="Income" left={left} right={right} />);
    expect(screen.getByRole("complementary", { name: "Income" })).toBeInTheDocument();
    const target = screen.getByRole("region", { name: "Income detail" });
    expect(container.querySelector("main")).toBeNull();
    expect(screen.getByRole("link", { name: "Skip to detail panel" })).toHaveAttribute(
      "href",
      `#${target.id}`
    );
  });
});
