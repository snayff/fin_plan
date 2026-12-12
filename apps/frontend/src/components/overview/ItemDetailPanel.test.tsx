import { describe, it, expect } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import { renderWithProviders } from "@/test/helpers/render";
import { server } from "@/test/msw/server";
import { mockError, mockRoute } from "@/test/msw/contract";
import { committedItemFixture } from "@/test/msw/fixtures";
import { ItemDetailPanel } from "./ItemDetailPanel";

const ref = { id: "bill-1", tier: "committed" as const, name: "Car insurance" };

const bill = committedItemFixture({
  id: "bill-1",
  name: "Car insurance",
  amount: 600,
  spendType: "yearly",
  subcategoryId: "sub-insurance",
  periods: [
    {
      id: "p1",
      householdId: "household-1",
      itemType: "committed_item",
      itemId: "bill-1",
      startDate: "2025-01-01T00:00:00.000Z",
      endDate: "2025-12-31T00:00:00.000Z",
      amount: 540,
      dueDate: null,
      createdAt: "2025-01-01T00:00:00.000Z",
    },
    {
      id: "p2",
      householdId: "household-1",
      itemType: "committed_item",
      itemId: "bill-1",
      startDate: "2026-01-01T00:00:00.000Z",
      endDate: null,
      amount: 600,
      dueDate: null,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ],
});

function LocationProbe() {
  const location = useLocation();
  return <p data-testid="location">{location.pathname + location.search}</p>;
}

function renderPanel() {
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
    server.use(mockRoute("GET /api/waterfall/committed", [bill]));
    renderPanel();

    expect(await screen.findByRole("heading", { name: "Car insurance" })).toBeTruthy();
    expect(screen.getByText("£600")).toBeTruthy();
    expect(screen.getByText("£50/mo")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Amount history" })).toBeTruthy();
  });

  it("names the tier in the breadcrumb", async () => {
    server.use(mockRoute("GET /api/waterfall/committed", [bill]));
    renderPanel();
    expect(await screen.findByRole("button", { name: /Committed/ })).toBeTruthy();
  });

  it("confirms through the tier's confirm route", async () => {
    let confirmed = false;
    server.use(
      mockRoute("GET /api/waterfall/committed", [bill]),
      mockRoute("POST /api/waterfall/committed/:id/confirm", ({ params }) => {
        confirmed = params.id === "bill-1";
        return bill;
      })
    );
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Still correct ✓" }));
    await waitFor(() => expect(confirmed).toBe(true));
  });

  it("edits on the tier page, focused on the item", async () => {
    server.use(mockRoute("GET /api/waterfall/committed", [bill]));
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Edit in Committed" }));
    expect(screen.getByTestId("location").textContent).toBe(
      "/committed?subcategory=sub-insurance&focus=bill-1"
    );
  });

  it("says so when the item no longer exists", async () => {
    server.use(mockRoute("GET /api/waterfall/committed", []));
    renderPanel();
    expect(await screen.findByText(/no longer exists/)).toBeTruthy();
  });

  it("shows the panel error when the item list fails to load", async () => {
    server.use(mockError("GET /api/waterfall/committed", 500, "boom"));
    renderPanel();
    expect(await screen.findByText("Failed to load")).toBeTruthy();
  });
});
