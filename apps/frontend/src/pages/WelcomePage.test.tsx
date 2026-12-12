import { describe, it, expect, beforeEach } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { renderWithProviders } from "@/test/helpers/render";
import { server } from "@/test/msw/server";
import { mockError, mockRoute } from "@/test/msw/contract";
import { householdFixture, userFixture } from "@/test/msw/fixtures";
import { useAuthStore } from "@/stores/authStore";
import WelcomePage from "./WelcomePage";

function renderWelcome() {
  return renderWithProviders(
    <Routes>
      <Route path="/welcome" element={<WelcomePage />} />
      <Route path="/overview" element={<p>Overview page</p>} />
    </Routes>,
    { initialEntries: ["/welcome"] }
  );
}

describe("WelcomePage", () => {
  beforeEach(() => {
    useAuthStore.setState({ user: { ...userFixture, activeHouseholdId: null }, accessToken: "t" });
  });

  it("sends a user who already has a household to the overview", async () => {
    useAuthStore.setState({ user: userFixture, accessToken: "t" });
    renderWelcome();
    expect(await screen.findByText("Overview page")).toBeTruthy();
  });

  it("creates and switches to the named household, then continues to the overview", async () => {
    server.use(
      mockRoute("POST /api/households", { ...householdFixture, name: "Smith household" }),
      mockRoute("POST /api/households/:id/switch", undefined)
    );
    renderWelcome();

    fireEvent.click(screen.getByRole("button", { name: "Get started" }));
    const create = screen.getByRole("button", { name: "Create household" }) as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText(/the smiths/i), {
      target: { value: "Smith household" },
    });
    fireEvent.click(create);

    expect(await screen.findByRole("heading", { name: "Smith household is ready!" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /go to overview/i }));
    expect(await screen.findByText("Overview page")).toBeTruthy();
  });

  it("stays on the name step when creating the household fails", async () => {
    server.use(mockError("POST /api/households", 500, "Server error"));
    renderWelcome();

    fireEvent.click(screen.getByRole("button", { name: "Get started" }));
    fireEvent.change(screen.getByPlaceholderText(/the smiths/i), {
      target: { value: "Smith household" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create household" }));

    await waitFor(() => {
      expect(
        (screen.getByRole("button", { name: "Create household" }) as HTMLButtonElement).disabled
      ).toBe(false);
    });
    expect(screen.getByRole("heading", { name: "Name your household" })).toBeTruthy();
  });
});
