import { describe, it, expect, vi } from "bun:test";
import { render, screen } from "@testing-library/react";
import { NudgeCard } from "./NudgeCard";

vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, ...props }: any) => (
      <div data-animated {...props}>
        {children}
      </div>
    ),
  },
}));

describe("NudgeCard", () => {
  it("renders the message inside a motion.div for entrance animation", () => {
    render(<NudgeCard message="Your yearly bill is due soon" />);
    const text = screen.getByText("Your yearly bill is due soon");
    expect(text.closest("[data-animated]")).toBeTruthy();
  });
});
