import { describe, it, expect, mock, beforeEach } from "bun:test";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/helpers/render";
import { mockApi } from "@/test/mockApi";

const logout = mock(() => Promise.resolve());

function useAuthStoreMock(selector: (state: unknown) => unknown) {
  return selector({ accessToken: "test-token", logout });
}
useAuthStoreMock.setState = () => {};

mock.module("@/stores/authStore", () => ({ useAuthStore: useAuthStoreMock }));
const api = mockApi();

import { ChangePasswordSection } from "./ChangePasswordSection";

beforeEach(() => {
  api.mockClear();
  logout.mockClear();
});

const NEW_PASSWORD = "a-brand-new-password";

async function submit(newPassword: string, confirm = newPassword) {
  const user = userEvent.setup();
  renderWithProviders(<ChangePasswordSection />);
  await user.type(screen.getByLabelText(/current password/i), "current-password-123");
  await user.type(screen.getByLabelText(/^new password$/i), newPassword);
  await user.type(screen.getByLabelText(/confirm new password/i), confirm);
  await user.click(screen.getByRole("button", { name: /change password/i }));
}

describe("ChangePasswordSection", () => {
  it.each([
    [
      "the new passwords do not match",
      NEW_PASSWORD,
      "different-password-xyz",
      /passwords do not match/i,
    ],
    ["the new password is shorter than 12 characters", "short", "short", /at least 12 characters/i],
  ])("blocks submission and shows an error when %s", async (_label, password, confirm, error) => {
    await submit(password, confirm);
    await waitFor(() => expect(screen.getByText(error)).toBeTruthy());
    expect(api).not.toHaveBeenCalled();
  });

  it("posts the change with the current token, confirms, and clears the fields", async () => {
    await submit(NEW_PASSWORD);
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith("POST /api/auth/change-password", {
        body: { currentPassword: "current-password-123", newPassword: NEW_PASSWORD },
        token: "test-token",
      })
    );
    await waitFor(() => expect(screen.getByText(/password changed/i)).toBeTruthy());
    for (const label of [/current password/i, /^new password$/i, /confirm new password/i]) {
      expect(screen.getByLabelText(label)).toHaveValue("");
    }
  });
});
