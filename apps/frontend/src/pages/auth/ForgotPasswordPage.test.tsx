import { describe, it, expect, beforeEach } from "bun:test";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/helpers/render";
import { mockApi } from "../../test/mockApi";

const api = mockApi();

import ForgotPasswordPage from "./ForgotPasswordPage";

beforeEach(() => {
  api.mockClear();
});

describe("ForgotPasswordPage", () => {
  it("renders an email field, submit button and a link back to sign in", () => {
    renderWithProviders(<ForgotPasswordPage />);
    expect(screen.getByLabelText(/email/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /send reset link/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /back to sign in/i }).getAttribute("href")).toBe(
      "/login"
    );
  });

  // The backend returns the same generic 200 for unknown emails — the page must
  // never branch on account existence (no enumeration).
  it.each([
    ["an existing", "user@test.com"],
    ["an unknown", "nobody@test.com"],
  ])("posts %s email and shows the same generic confirmation", async (_label, email) => {
    const user = userEvent.setup();
    renderWithProviders(<ForgotPasswordPage />);
    await user.type(screen.getByLabelText(/email/i), email);
    await user.click(screen.getByRole("button", { name: /send reset link/i }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith("POST /api/auth/forgot-password", { body: { email } })
    );
    await waitFor(() =>
      expect(screen.getByText(/if an account exists for that email/i)).toBeTruthy()
    );
  });
});
