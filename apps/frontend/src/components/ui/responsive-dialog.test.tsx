import { afterEach, describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { Dialog, DialogTitle, DialogTrigger } from "./dialog";
import { ResponsiveDialogContent } from "./responsive-dialog";

function renderDialog(mobile: boolean, props: ComponentProps<typeof ResponsiveDialogContent> = {}) {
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
  render(
    <Dialog open>
      <DialogTrigger>open</DialogTrigger>
      <ResponsiveDialogContent {...props}>
        <DialogTitle>Test</DialogTitle>
      </ResponsiveDialogContent>
    </Dialog>
  );
  return screen.getByRole("dialog");
}

const originalMatchMedia = window.matchMedia;

describe("ResponsiveDialogContent", () => {
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  test.each([
    ["centred on desktop", false, {}, ["left-[50%]", "top-[50%]"], []],
    [
      "a bottom-anchored sheet on mobile (variant sheet)",
      true,
      { variant: "sheet" as const },
      ["bottom-0", "rounded-t-xl"],
      ["left-[50%]"],
    ],
    [
      "full-screen on mobile (variant fullscreen)",
      true,
      { variant: "fullscreen" as const },
      ["w-screen", "h-[100dvh]"],
      [],
    ],
  ])("renders %s", (_label, mobile, props, present, absent) => {
    const dialog = renderDialog(mobile, props);
    for (const cls of present) expect(dialog.className).toContain(cls);
    for (const cls of absent) expect(dialog.className).not.toContain(cls);
  });

  test.each([
    [false, true],
    [true, false],
  ])("hideCloseButton=%p renders the close button: %p", (hideCloseButton, shown) => {
    renderDialog(false, { hideCloseButton });
    expect(screen.queryByText("Close") !== null).toBe(shown);
  });
});
