import { describe, it, expect, beforeEach } from "bun:test";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/helpers/render";
import { mockApi } from "../../test/mockApi";

const api = mockApi();

import ResetPasswordPage from "./ResetPasswordPage";

beforeEach(() => {
  api.mockClear();
});

const PASSWORD = "brand-new-password-1";

async function submit({ search = "?token=valid-token", confirm = PASSWORD } = {}) {
  const user = userEvent.setup();
  renderWithProviders(<ResetPasswordPage />, { initialEntries: [`/reset-password${search}`] });
  await user.type(screen.getByLabelText(/^new password$/i), PASSWORD);
  await user.type(screen.getByLabelText(/confirm new password/i), confirm);
  await user.click(screen.getByRole("button", { name: /reset password/i }));
}

describe("ResetPasswordPage", () => {
  it("posts the URL token and new password, then shows success and a sign-in link", async () => {
    await submit({ search: "?token=token-abc" });
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith("POST /api/auth/reset-password", {
        body: { token: "token-abc", newPassword: PASSWORD },
      })
    );
    await waitFor(() => expect(screen.getByText(/your password has been reset/i)).toBeTruthy());
    expect(screen.getByRole("link", { name: /go to sign in/i }).getAttribute("href")).toBe(
      "/login"
    );
  });

  it("blocks submission and shows an error when passwords do not match", async () => {
    await submit({ confirm: "different-password-1" });
    await waitFor(() => expect(screen.getByText(/passwords do not match/i)).toBeTruthy());
    expect(api).not.toHaveBeenCalled();
  });

  it("shows a generic error when the reset request fails", async () => {
    api.mockRejectedValueOnce({ message: "This reset link is invalid or has expired" });
    await submit();
    await waitFor(() => expect(screen.getByText(/invalid or has expired/i)).toBeTruthy());
  });

  it("shows an error when the token is missing from the URL", async () => {
    await submit({ search: "" });
    await waitFor(() => expect(screen.getByText(/invalid or has expired/i)).toBeTruthy());
    expect(api).not.toHaveBeenCalled();
  });
});
