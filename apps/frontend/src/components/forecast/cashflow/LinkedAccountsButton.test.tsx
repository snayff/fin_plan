import { describe, it, expect, mock } from "bun:test";
import { render, screen } from "@testing-library/react";

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: undefined }),
}));

import { LinkedAccountsButton } from "./LinkedAccountsButton";

const renderButton = (startingBalance: number, linkedCount: number, oldest: string | null) =>
  render(
    <LinkedAccountsButton
      startingBalance={startingBalance}
      linkedCount={linkedCount}
      oldestBalanceDate={oldest}
      onClick={() => {}}
      isOpen={false}
    />
  );

describe("LinkedAccountsButton", () => {
  it("renders ACCOUNT BALANCES label, value, as-of date and account count", () => {
    renderButton(4200, 2, "2026-04-03");
    expect(screen.getByText(/account balances/i)).toBeTruthy();
    expect(screen.getByText(/£4,200/)).toBeTruthy();
    expect(screen.getByText(/as of 3 Apr/)).toBeTruthy();
    expect(screen.getByText(/2 accounts/)).toBeTruthy();
  });

  it("omits as-of when oldestBalanceDate is null", () => {
    renderButton(500, 1, null);
    expect(screen.getByText(/account balances/i)).toBeTruthy();
    expect(screen.queryByText(/as of/)).toBeNull();
    expect(screen.getByText(/1 accounts/)).toBeTruthy();
  });

  it("shows empty state copy when no accounts linked", () => {
    renderButton(0, 0, null);
    expect(screen.getByText(/link accounts to anchor your cashflow/i)).toBeTruthy();
  });
});
