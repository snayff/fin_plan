import { describe, it, expect, mock } from "bun:test";
import { renderWithProviders } from "@/test/helpers/render";
import { screen, fireEvent } from "@testing-library/react";
import { TimeHorizonSelector } from "./TimeHorizonSelector";
import type { ForecastHorizon } from "@finplan/shared";

describe("TimeHorizonSelector", () => {
  it("renders all five horizon buttons, marking only the active one as pressed", () => {
    renderWithProviders(<TimeHorizonSelector value={20} onChange={() => {}} />);
    for (const label of ["1y", "3y", "10y", "20y", "30y"]) {
      const pressed = screen.getByRole("button", { name: label }).getAttribute("aria-pressed");
      expect(pressed === "true").toBe(label === "20y");
    }
  });

  it("calls onChange with the selected horizon", () => {
    const onChange = mock((v: ForecastHorizon) => v);
    renderWithProviders(<TimeHorizonSelector value={10} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "30y" }));
    expect(onChange).toHaveBeenCalledWith(30);
  });
});
