import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { IsaTaxYearBanner } from "../IsaTaxYearBanner";

const account = {
  id: "a1",
  type: "Savings" as const,
  isISA: true,
  isaYearContribution: 12000,
  updatedAt: "2026-03-15T10:00:00Z",
  memberId: "m1",
};

function renderBanner(overrides: Partial<typeof account> | object = {}, today = "2026-04-10") {
  const onZero = mock(() => {});
  const view = render(
    <IsaTaxYearBanner
      account={{ ...account, ...overrides } as typeof account}
      today={new Date(today)}
      onZero={onZero}
      showPence={false}
    />
  );
  return { ...view, onZero };
}

describe("IsaTaxYearBanner", () => {
  it("renders the banner and calls onZero from the action button", () => {
    const { onZero } = renderBanner();
    expect(screen.getByText(/new tax year began/i)).toBeInTheDocument();
    expect(screen.getByText(/£12,000/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /zero this year's contribution/i }));
    expect(onZero).toHaveBeenCalled();
  });

  it.each([
    ["isaYearContribution is 0", { isaYearContribution: 0 }, undefined],
    ["account updated since 6 April", { updatedAt: "2026-04-08T10:00:00Z" }, undefined],
    ["before 6 April", {}, "2026-04-03"],
    ["a non-Savings account type", { type: "Pension" }, undefined],
    ["isISA is false", { isISA: false }, undefined],
  ])("does not render when %s", (_label, overrides, today) => {
    const { container } = renderBanner(overrides, today);
    expect(container.firstChild).toBeNull();
  });
});
