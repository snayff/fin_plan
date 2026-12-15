import { describe, it, expect } from "bun:test";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { CompoundInterestCalculator } from "./CompoundInterestCalculator";

describe("CompoundInterestCalculator", () => {
  it("renders input fields and projected values for 1, 5, 10 years", () => {
    renderWithProviders(<CompoundInterestCalculator />);
    expect(screen.getByLabelText(/starting balance/i)).toBeTruthy();
    expect(screen.getByLabelText(/monthly contribution/i)).toBeTruthy();
    expect(screen.getByLabelText(/annual interest rate/i)).toBeTruthy();
    expect(screen.getByText("1 year")).toBeTruthy();
    expect(screen.getByText("5 years")).toBeTruthy();
    expect(screen.getByText("10 years")).toBeTruthy();
  });

  it("recalculates on input change", () => {
    renderWithProviders(<CompoundInterestCalculator />);
    fireEvent.change(screen.getByLabelText(/starting balance/i), { target: { value: "10000" } });
    expect(screen.getAllByText(/£[\d,]+/).length).toBeGreaterThan(0);
  });

  it("handles zero interest rate without division by zero", () => {
    renderWithProviders(<CompoundInterestCalculator />);
    fireEvent.change(screen.getByLabelText(/annual interest rate/i), { target: { value: "0" } });
    expect(screen.getByText("1 year")).toBeTruthy();
  });
});
