import { describe, it, expect, mock, beforeEach } from "bun:test";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/helpers/render";
import { setUnauthenticated } from "../../test/helpers/auth";
import RegisterPage from "./RegisterPage";
import { useAuthStore } from "../../stores/authStore";

const showErrorMock = mock(() => {});

mock.module("../../lib/toast", () => ({
  showError: showErrorMock,
  showSuccess: mock(() => {}),
}));

beforeEach(() => {
  setUnauthenticated();
  showErrorMock.mockReset();
});

async function fillAndSubmit(password: string, confirm = password) {
  const user = userEvent.setup();
  renderWithProviders(<RegisterPage />);
  await user.type(screen.getByLabelText(/full name/i), "Test User");
  await user.type(screen.getByLabelText(/^email$/i), "test@test.com");
  await user.type(screen.getByLabelText(/^password$/i), password);
  await user.type(screen.getByLabelText(/confirm password/i), confirm);
  await user.click(screen.getByRole("button", { name: /create account/i }));
}

const stubRegister = (impl: () => Promise<unknown>) => {
  const registerMock = mock(impl);
  useAuthStore.setState({ register: registerMock } as any);
  return registerMock;
};

describe("RegisterPage", () => {
  it("renders all form fields, the create account button and a link to login", () => {
    renderWithProviders(<RegisterPage />);
    for (const label of [/full name/i, /^email$/i, /^password$/i, /confirm password/i]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    expect(screen.getByRole("button", { name: /create account/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /sign in/i }).getAttribute("href")).toBe("/login");
  });

  it.each([
    ["passwords do not match", "password123456", "differentpass12", "Passwords do not match"],
    ["password is too short", "short", "short", /at least 12 characters/i],
  ])("shows an inline error and the fix-errors toast when %s", async (_l, pw, confirm, error) => {
    await fillAndSubmit(pw, confirm);
    await waitFor(() => expect(screen.getByText(error)).toBeTruthy());
    expect(showErrorMock).toHaveBeenCalledWith("Please fix the errors below.");
  });

  it("calls register on valid form submit", async () => {
    const registerMock = stubRegister(() => Promise.resolve(undefined));
    await fillAndSubmit("password123456");
    await waitFor(() =>
      expect(registerMock).toHaveBeenCalledWith({
        name: "Test User",
        email: "test@test.com",
        password: "password123456",
      })
    );
  });

  it("displays the API error inline and as a toast on registration failure", async () => {
    stubRegister(() => Promise.reject({ message: "Email already exists" }));
    await fillAndSubmit("password123456");
    await waitFor(() => expect(screen.getByText("Email already exists")).toBeTruthy());
    expect(showErrorMock).toHaveBeenCalledWith("Email already exists");
  });

  it("calls showError toast with fallback message when API error has no message", async () => {
    stubRegister(() => Promise.reject({}));
    await fillAndSubmit("password123456");
    await waitFor(() => expect(showErrorMock).toHaveBeenCalledWith("Registration failed"));
  });
});
