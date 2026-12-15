import { describe, it, expect, vi } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SearchTriggerIcon } from "../SearchTriggerIcon";

describe("SearchTriggerIcon", () => {
  it("renders a labelled Search button that calls onOpen when clicked", async () => {
    const spy = vi.fn();
    render(<SearchTriggerIcon onOpen={spy} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /search/i }));
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
