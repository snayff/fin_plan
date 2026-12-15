import { describe, it, expect, mock } from "bun:test";
import { render, screen } from "@testing-library/react";
import { PanelError } from "./PanelError";

describe("PanelError", () => {
  it.each(["left", "right", "detail"] as const)("renders the %s variant", (variant) => {
    render(<PanelError variant={variant} onRetry={() => {}} />);
    expect(screen.getByText("Failed to load")).toBeTruthy();
  });

  it("renders the optional message and calls onRetry when Retry is clicked", () => {
    const onRetry = mock(() => {});
    render(<PanelError variant="right" onRetry={onRetry} message="Could not load accounts" />);
    expect(screen.getByText("Could not load accounts")).toBeTruthy();
    screen.getByText("Retry").click();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
