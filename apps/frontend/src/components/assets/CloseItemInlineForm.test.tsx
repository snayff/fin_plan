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

describe("CloseItemInlineForm", () => {
  it("blocks closing an asset that still has value", () => {
    const onConfirm = mock(() => {});
    render(
      <CloseItemInlineForm
        itemKind="asset"
        itemId="x"
        currentBalance={5000}
        onConfirm={onConfirm}
        onCancel={() => {}}
      />
    );
    expect(screen.getByText(/can only be closed once its value is £0/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("closes a £0 asset", () => {
    const onConfirm = mock(() => {});
    render(
      <CloseItemInlineForm
        itemKind="asset"
        itemId="x"
        currentBalance={0}
        onConfirm={onConfirm}
        onCancel={() => {}}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onConfirm).toHaveBeenCalledWith({ date: todayISO(), transferToAccountId: null });
  });

  it("offers a transfer for an account with money, excluding itself", () => {
    const onConfirm = mock(() => {});
    render(
      <CloseItemInlineForm
        itemKind="account"
        itemId="a1"
        currentBalance={1500}
        onConfirm={onConfirm}
        onCancel={() => {}}
      />
    );
    const select = screen.getByLabelText("Transfer balance to") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      "No transfer",
      "Monzo (Current)",
    ]);
    fireEvent.change(select, { target: { value: "a2" } });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onConfirm).toHaveBeenCalledWith({ date: todayISO(), transferToAccountId: "a2" });
  });

  it("does not ask about a transfer when the account is already £0", () => {
    render(
      <CloseItemInlineForm
        itemKind="account"
        itemId="a1"
        currentBalance={0}
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    );
    expect(screen.queryByLabelText("Transfer balance to")).toBeNull();
  });

  it("rejects a future close date", () => {
    const onConfirm = mock(() => {});
    render(
      <CloseItemInlineForm
        itemKind="account"
        itemId="a1"
        currentBalance={0}
        onConfirm={onConfirm}
        onCancel={() => {}}
      />
    );
    fireEvent.change(screen.getByLabelText("Close date"), { target: { value: "2999-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByText("Date cannot be in the future")).toBeTruthy();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
