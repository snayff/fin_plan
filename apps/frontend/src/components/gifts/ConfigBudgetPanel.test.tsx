import { describe, it, expect, mock, beforeEach } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";

const mutate = mock((_args: { year: number; data: { annualBudget: number } }) => {});

mock.module("@/hooks/useGifts", () => ({
  useSetGiftBudget: () => ({ mutate, isPending: false }),
}));

import { ConfigBudgetPanel } from "./ConfigBudgetPanel";

beforeEach(() => mutate.mockClear());

const renderPanel = (readOnly = false) =>
  render(<ConfigBudgetPanel year={2026} readOnly={readOnly} currentBudget={500} />);

describe("ConfigBudgetPanel", () => {
  it("disables save until the value changes, then saves the parsed budget", () => {
    renderPanel();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "750" } });
    fireEvent.click(save);
    expect(mutate).toHaveBeenCalledWith({ year: 2026, data: { annualBudget: 750 } });
  });

  it("saves on Enter keypress", () => {
    renderPanel();
    const input = screen.getByRole("spinbutton");
    fireEvent.change(input, { target: { value: "900" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(mutate).toHaveBeenCalledWith({ year: 2026, data: { annualBudget: 900 } });
  });

  it("disables the input in read-only mode", () => {
    renderPanel(true);
    expect(screen.getByRole("spinbutton")).toBeDisabled();
  });
});
