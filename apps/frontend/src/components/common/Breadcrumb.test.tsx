import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { Breadcrumb } from "./Breadcrumb";

describe("Breadcrumb", () => {
  it("renders a labelled trail with the current location marked", () => {
    render(<Breadcrumb parent="Committed" current="Monthly bills" onBack={() => {}} />);
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeTruthy();
    expect(screen.getByText("Monthly bills").getAttribute("aria-current")).toBe("page");
  });

  it("names the back button by its parent and calls onBack", () => {
    const onBack = mock(() => {});
    render(<Breadcrumb parent="Income" current="Salary" onBack={onBack} backTestId="back" />);
    const back = screen.getByRole("button", { name: "Income" });
    expect(back.getAttribute("data-testid")).toBe("back");
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
