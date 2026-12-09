import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { LeftNavButton } from "./LeftNavButton";

describe("LeftNavButton", () => {
  it("marks the selected button with aria-current and the accent indicator", () => {
    render(
      <>
        <LeftNavButton selected onClick={() => {}} trailing="£10">
          Housing
        </LeftNavButton>
        <LeftNavButton selected={false} onClick={() => {}}>
          Transport
        </LeftNavButton>
      </>
    );
    const selected = screen.getByRole("button", { name: /Housing/ });
    expect(selected.getAttribute("aria-current")).toBe("true");
    expect(selected.className).toContain("text-page-accent");
    expect(selected.querySelector(".border-l-2")?.className).toContain("bg-page-accent/14");
    expect(screen.getByText("£10")).toBeTruthy();

    const other = screen.getByRole("button", { name: "Transport" });
    expect(other.getAttribute("aria-current")).toBeNull();
    expect(other.querySelector(".border-l-2")).toBeNull();
  });

  it("uses the accent it is given", () => {
    render(
      <LeftNavButton
        selected
        onClick={() => {}}
        accent={{
          textClass: "text-tier-income",
          hoverBgClass: "hover:bg-tier-income/5",
          selectedBgClass: "bg-tier-income/14",
          borderClass: "border-tier-income",
        }}
      >
        Salary
      </LeftNavButton>
    );
    const button = screen.getByRole("button", { name: "Salary" });
    expect(button.className).toContain("text-tier-income");
    expect(button.querySelector(".border-tier-income")).not.toBeNull();
  });

  it("has the shared keyboard focus ring and calls onClick", () => {
    const onClick = mock(() => {});
    render(
      <LeftNavButton selected={false} onClick={onClick}>
        Income
      </LeftNavButton>
    );
    const button = screen.getByRole("button", { name: "Income" });
    expect(button.className).toContain("focus-visible:ring-2");
    expect(button.className).toContain("focus-visible:ring-ring");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
