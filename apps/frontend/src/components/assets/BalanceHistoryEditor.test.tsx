import { describe, it, expect } from "bun:test";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { BalanceHistoryEditor } from "./BalanceHistoryEditor";
import { renderWithProviders } from "@/test/helpers/render";
import { server } from "@/test/msw/server";
import { mockRoute } from "@/test/msw/contract";

const ENTRIES = [
  {
    id: "b2",
    assetId: "as1",
    value: 260000,
    date: "2026-03-01T00:00:00.000Z",
    note: null,
    createdAt: "2026-03-01T00:00:00.000Z",
  },
  {
    id: "b1",
    assetId: "as1",
    value: 250000,
    date: "2025-06-01T00:00:00.000Z",
    note: null,
    createdAt: "2025-06-01T00:00:00.000Z",
  },
];

function useHistory(entries = ENTRIES) {
  server.use(mockRoute("GET /api/assets/assets/:id/balances", entries));
}

describe("BalanceHistoryEditor", () => {
  it("lists every valuation, newest first, marking the latest as current", async () => {
    useHistory();
    renderWithProviders(<BalanceHistoryEditor kind="asset" ownerId="as1" showPence={false} />);
    const rows = await screen.findAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("£260,000");
    expect(rows[0]).toHaveTextContent("Current");
    expect(rows[1]).toHaveTextContent("£250,000");
    expect(rows[1]).not.toHaveTextContent("Current");
  });

  it("shows an empty message when nothing is recorded", async () => {
    useHistory([]);
    renderWithProviders(<BalanceHistoryEditor kind="asset" ownerId="as1" showPence={false} />);
    expect(await screen.findByText("No valuations recorded yet")).toBeInTheDocument();
  });

  it("removes a valuation via DELETE on the entry", async () => {
    useHistory();
    let deleted: string | null = null;
    server.use(
      mockRoute("DELETE /api/assets/assets/:id/balances/:balanceId", ({ params }) => {
        deleted = params.balanceId as string;
        return undefined;
      })
    );
    renderWithProviders(<BalanceHistoryEditor kind="asset" ownerId="as1" showPence={false} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Remove valuation from 1 Jun 2025" })
    );
    await waitFor(() => expect(deleted).toBe("b1"));
  });

  it("adds a dated valuation for an account", async () => {
    let body: unknown = null;
    server.use(
      mockRoute(
        "POST /api/assets/accounts/:id/balance",
        async ({ request }) => {
          body = await request.json();
          return {
            id: "b9",
            accountId: "ac1",
            value: 1500,
            date: "2026-01-15T00:00:00.000Z",
            note: null,
            createdAt: "2026-01-15T00:00:00.000Z",
          };
        },
        { status: 201 }
      )
    );
    renderWithProviders(<BalanceHistoryEditor kind="account" ownerId="ac1" showPence={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "+ Add valuation" }));
    fireEvent.change(screen.getByLabelText("New valuation date"), {
      target: { value: "2026-01-15" },
    });
    fireEvent.change(screen.getByLabelText("New valuation value"), {
      target: { value: "1,500" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(body).toEqual({ value: 1500, date: "2026-01-15" }));
  });
});
