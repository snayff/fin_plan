import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: undefined }),
}));

import { WaterfallSankey } from "./WaterfallSankey";

describe("WaterfallSankey", () => {
  const defaultProps = { income: 5000, committed: 2000, discretionary: 1500, surplus: 1500 };

  it("renders column labels and three bands (committed, discretionary, surplus)", () => {
    const { container } = render(<WaterfallSankey {...defaultProps} />);
    expect(screen.getByText("Income")).toBeTruthy();
    expect(screen.getByText("Surplus")).toBeTruthy();
    expect(container.querySelectorAll("path").length).toBe(3);
  });

  it("shows tooltip on band hover", () => {
    render(<WaterfallSankey {...defaultProps} />);
    fireEvent.mouseEnter(screen.getAllByRole("img")[0]!);
    expect(screen.getByRole("tooltip")).toBeTruthy();
  });

  it("renders nothing when income is zero", () => {
    const { container } = render(
      <WaterfallSankey income={0} committed={0} discretionary={0} surplus={0} />
    );
    expect(container.querySelectorAll("path").length).toBe(0);
  });
});
