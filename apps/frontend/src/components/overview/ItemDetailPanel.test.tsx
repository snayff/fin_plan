import { describe, it, expect } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import { renderWithProviders } from "@/test/helpers/render";
import { server } from "@/test/msw/server";
import { mockError, mockRoute } from "@/test/msw/contract";
import { committedItemFixture } from "@/test/msw/fixtures";
import { ItemDetailPanel } from "./ItemDetailPanel";

const ref = { id: "bill-1", tier: "committed" as const, name: "Car insurance" };

const period = (id: string, startDate: string, endDate: string | null, amount: number) => ({
  id,
  householdId: "household-1",
  itemType: "committed_item" as const,
  itemId: "bill-1",
  startDate,
  endDate,
  amount,
  dueDate: null,
  createdAt: startDate,
});

const bill = committedItemFixture({
  id: "bill-1",
  name: "Car insurance",
  amount: 600,
  spendType: "yearly",
  subcategoryId: "sub-insurance",
  periods: [
    period("p1", "2025-01-01T00:00:00.000Z", "2025-12-31T00:00:00.000Z", 540),
    period("p2", "2026-01-01T00:00:00.000Z", null, 600),
  ],
});

function LocationProbe() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname + location.search}</p>;
}

/** Serve the committed list (default: just the bill), then render the panel. */
function renderPanel(...handlers: Parameters<typeof server.use>) {
  server.use(...(handlers.length ? handlers : [mockRoute("GET /api/waterfall/committed", [bill])]));
  return renderWithProviders(
    <Routes>
      <Route path="/overview" element={<ItemDetailPanel item={ref} onBack={() => {}} />} />
      <Route path="*" element={<LocationProbe />} />
    </Routes>,
    { initialEntries: ["/overview"] }
  );
}

describe("ItemDetailPanel", () => {
  it("shows the item from its tier's list, with the yearly amount amortised", async () => {
    renderPanel();

    expect(await screen.findByRole("heading", { name: "Car insurance" })).toBeTruthy();
    expect(screen.getByText("£600")).toBeTruthy();
    expect(screen.getByText("£50/mo")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Amount history" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Committed" })).toBeTruthy(); // tier breadcrumb
  });

  it("confirms through the tier's confirm route", async () => {
    let confirmed = false;
    renderPanel(
      mockRoute("GET /api/waterfall/committed", [bill]),
      mockRoute("POST /api/waterfall/committed/:id/confirm", ({ params }) => {
        confirmed = params.id === "bill-1";
        return bill;
      })
    );

    fireEvent.click(await screen.findByRole("button", { name: "Still correct ✓" }));
    await waitFor(() => expect(confirmed).toBe(true));
  });

  it("edits on the tier page, focused on the item", async () => {
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Edit in Committed" }));
    expect(screen.getByTestId("location").textContent).toBe(
      "/committed?subcategory=sub-insurance&focus=bill-1"
    );
  });

  it("says so when the item no longer exists", async () => {
    renderPanel(mockRoute("GET /api/waterfall/committed", []));
    expect(await screen.findByText(/no longer exists/)).toBeTruthy();
  });

  it("shows the panel error when the item list fails to load", async () => {
    renderPanel(mockError("GET /api/waterfall/committed", 500, "boom"));
    expect(await screen.findByText("Failed to load")).toBeTruthy();
  });
});
