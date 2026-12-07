import { useAuthStore } from "../../stores/authStore";
import { userFixture } from "../msw/fixtures";

/** The signed-in user: the same record the default `GET /api/auth/me` handler serves. */
export const mockUser = userFixture;

export function setAuthenticated(user = mockUser, token = "mock-access-token") {
  useAuthStore.setState({
    user,
    accessToken: token,
    isAuthenticated: true,
    authStatus: "authenticated",
    isLoading: false,
    error: null,
  });
}

export function setUnauthenticated() {
  useAuthStore.setState({
    user: null,
    accessToken: null,
    isAuthenticated: false,
    authStatus: "unauthenticated",
    isLoading: false,
    error: null,
  });
}
