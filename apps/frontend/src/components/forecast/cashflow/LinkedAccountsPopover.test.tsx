import { describe, it, expect } from "bun:test";
import { renderWithProviders } from "@/test/helpers/render";
import { server } from "@/test/msw/server";
import { mockRoute } from "@/test/msw/contract";
import { LinkedAccountsPopover } from "./LinkedAccountsPopover";
import { fireEvent, screen, waitFor } from "@testing-library/react";

const account = (isCashflowLinked: boolean) => ({
  id: "a1",
  name: "Joint Current",
  type: "Current" as const,
  isCashflowLinked,
  latestBalance: 4200,
  latestBalanceDate: "2026-04-01",
});

describe("LinkedAccountsPopover", () => {
  it("lists linked accounts returned by the API", async () => {
    server.use(mockRoute("GET /api/cashflow/linkable-accounts", [account(true)]));
    renderWithProviders(<LinkedAccountsPopover onClose={() => {}} />);
    expect(await screen.findByText(/joint current/i)).toBeTruthy();
  });

  it("toggles isCashflowLinked when checkbox clicked", async () => {
    let received: { updates: unknown } | null = null;
    server.use(
      mockRoute("GET /api/cashflow/linkable-accounts", [account(false)]),
      mockRoute("POST /api/cashflow/linkable-accounts/bulk", async ({ request }) => {
        received = (await request.json()) as { updates: unknown };
        return [{ id: "a1", name: "Joint Current", type: "Current", isCashflowLinked: true }];
      })
    );
    renderWithProviders(<LinkedAccountsPopover onClose={() => {}} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: /joint current/i }));
    await waitFor(() => expect(received).not.toBeNull());
    expect(received!.updates).toEqual([{ accountId: "a1", isCashflowLinked: true }]);
  });
});
