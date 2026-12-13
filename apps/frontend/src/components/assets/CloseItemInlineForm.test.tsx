import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";

import { todayISO } from "@/utils/dates";

const accounts = [
  { id: "a1", name: "Zopa", type: "Savings" },
  { id: "a2", name: "Monzo", type: "Current" },
];

mock.module("@/hooks/useAssets", () => ({
  useAllAccounts: () => ({ data: accounts, isLoading: false }),
}));

mock.module("@/hooks/useFormatCurrency", () => ({
  useFormatCurrency: () => (v: number) => `£${v}`,
}));

const { CloseItemInlineForm } = await import("./CloseItemInlineForm");

function renderForm(itemKind: "asset" | "account", currentBalance: number) {
  const onConfirm = mock(() => {});
  render(
    <CloseItemInlineForm
      itemKind={itemKind}
      itemId={itemKind === "account" ? "a1" : "x"}
      currentBalance={currentBalance}
      onConfirm={onConfirm}
      onCancel={() => {}}
    />
  );
  return onConfirm;
}

const close = () => fireEvent.click(screen.getByRole("button", { name: "Close" }));

describe("CloseItemInlineForm", () => {
  it("blocks closing an asset that still has value", () => {
    renderForm("asset", 5000);
    expect(screen.getByText(/can only be closed once its value is £0/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("closes a £0 asset", () => {
    const onConfirm = renderForm("asset", 0);
    close();
    expect(onConfirm).toHaveBeenCalledWith({ date: todayISO(), transferToAccountId: null });
  });

  it("offers a transfer for an account with money, excluding itself", () => {
    const onConfirm = renderForm("account", 1500);
    const select = screen.getByLabelText("Transfer balance to") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      "No transfer",
      "Monzo (Current)",
    ]);
    fireEvent.change(select, { target: { value: "a2" } });
    close();
    expect(onConfirm).toHaveBeenCalledWith({ date: todayISO(), transferToAccountId: "a2" });
  });

  it("does not ask about a transfer for a £0 account, and rejects a future close date", () => {
    const onConfirm = renderForm("account", 0);
    expect(screen.queryByLabelText("Transfer balance to")).toBeNull();
    fireEvent.change(screen.getByLabelText("Close date"), { target: { value: "2999-01-01" } });
    close();
    expect(screen.getByText("Date cannot be in the future")).toBeTruthy();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
