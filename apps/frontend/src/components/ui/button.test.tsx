import { describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Button } from "./button";

describe("Button size variants (mobile a11y)", () => {
  test.each([
    ["default: 44px mobile, 36px desktop", undefined, ["h-11", "sm:h-9"]],
    ["icon: 44px square mobile, 36px square desktop", "icon", ["h-11", "w-11", "sm:h-9", "sm:w-9"]],
    ["lg: 48px mobile, 40px desktop", "lg", ["h-12", "sm:h-10"]],
    // sm deliberately stays smaller on mobile.
    ["sm: 36px mobile, 32px desktop", "sm", ["h-9", "sm:h-8"]],
  ] as const)("%s", (_label, size, classes) => {
    render(<Button size={size} aria-label="btn" />);
    const btn = screen.getByRole("button", { name: "btn" });
    for (const cls of classes) expect(btn.className).toContain(cls);
  });
});
