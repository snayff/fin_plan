import { describe, it, expect, mock, beforeEach } from "bun:test";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../test/helpers/render";
import { setUnauthenticated } from "../../test/helpers/auth";
import LoginPage from "./LoginPage";
import { useAuthStore } from "../../stores/authStore";

beforeEach(() => {
  setUnauthenticated();
});

const rememberMe = () => screen.getByRole("checkbox", { name: /remember me on this device/i });

async function signIn(
  impl: () => Promise<unknown>,
  { password = "password123456", remember = false } = {}
) {
  const loginMock = mock(impl);
  useAuthStore.setState({ login: loginMock } as any);
  const user = userEvent.setup();
  renderWithProviders(<LoginPage />);
  await user.type(screen.getByLabelText(/email/i), "test@test.com");
  await user.type(screen.getByLabelText(/password/i), password);
  if (remember) await user.click(rememberMe());
  await user.click(screen.getByRole("button", { name: /sign in/i }));
  return loginMock;
}

describe("LoginPage", () => {
  it("renders the fields, sign in button and a link to register", () => {
    renderWithProviders(<LoginPage />);
    expect(screen.getByLabelText(/email/i)).toBeTruthy();
    expect(screen.getByLabelText(/password/i)).toBeTruthy();
    expect(rememberMe()).toBeTruthy();
    expect(screen.getByRole("button", { name: /sign in/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /sign up/i }).getAttribute("href")).toBe("/register");
  });

  it.each([false, true])("calls login on submit with rememberMe=%p", async (remember) => {
    const loginMock = await signIn(() => Promise.resolve(undefined), { remember });
    await waitFor(() =>
      expect(loginMock).toHaveBeenCalledWith({
        email: "test@test.com",
        password: "password123456",
        rememberMe: remember,
      })
    );
  });

  it("shows loading state during submission", async () => {
    let resolveLogin: (v?: unknown) => void = () => {};
    await signIn(() => new Promise((resolve) => (resolveLogin = resolve)));
    expect(
      (screen.getByRole("button", { name: /signing in/i }) as HTMLButtonElement).disabled
    ).toBe(true);
    resolveLogin();
  });

  it("displays error message on login failure", async () => {
    await signIn(() => Promise.reject({ message: "Invalid email or password" }), {
      password: "wrongpassword1",
    });
    await waitFor(() => expect(screen.getByText("Invalid email or password")).toBeTruthy());
  });
});
