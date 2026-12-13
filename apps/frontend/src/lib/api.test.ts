import { describe, it, expect, mock, beforeEach, spyOn } from "bun:test";
import { mockUser } from "../test/helpers/auth";

const refreshTokenMock = mock(() => Promise.resolve({ accessToken: "new-token", user: mockUser }));
mock.module("./session", () => ({ NO_SESSION: "NO_SESSION", refreshToken: refreshTokenMock }));

const { useAuthStore } = await import("../stores/authStore");
const { apiClient } = await import("./api");
// The refresh carries the user, so no request (e.g. GET /me) should follow it.
const fetchSpy = spyOn(globalThis, "fetch");
const client = apiClient as any;

function base64url(value: string): string {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function tokenExpiringInMs(ms: number): string {
  const exp = Math.floor((Date.now() + ms) / 1000);
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(JSON.stringify({ sub: "user-1", exp }));
  return `${header}.${body}.signature`;
}

const signIn = (accessToken: string) =>
  useAuthStore.setState({
    user: mockUser,
    accessToken,
    isAuthenticated: true,
    authStatus: "authenticated",
  });

beforeEach(() => {
  client.csrfToken = null;
  client.isRefreshing = false;
  client.refreshPromise = null;
  refreshTokenMock.mockReset();
  refreshTokenMock.mockResolvedValue({ accessToken: "new-token", user: mockUser });
  fetchSpy.mockClear();
});

describe("ApiClient token refresh", () => {
  it("updates access token when user is already loaded", async () => {
    signIn("old-token");
    expect(await client.handleTokenRefresh()).toBe("new-token");
    expect(useAuthStore.getState().accessToken).toBe("new-token");
    expect(useAuthStore.getState().user).toEqual(mockUser);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("takes the user from the refresh response on cold start", async () => {
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      authStatus: "initializing",
    });
    expect(await client.handleTokenRefresh()).toBe("new-token");
    expect(useAuthStore.getState()).toMatchObject({
      user: mockUser,
      accessToken: "new-token",
      isAuthenticated: true,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("ApiClient.resolveAccessToken (proactive pre-flight)", () => {
  const fresh = tokenExpiringInMs(60 * 60 * 1000);
  it.each([
    ["no token is supplied", null, null],
    ["the token is not near expiry", fresh, fresh],
    ["the token has no decodable exp", "not-a-jwt", "not-a-jwt"],
  ])("returns the supplied token without refreshing when %s", async (_name, token, expected) => {
    signIn(token ?? "stored");
    expect(await client.resolveAccessToken(token)).toBe(expected);
    expect(refreshTokenMock).not.toHaveBeenCalled();
  });

  it("refreshes an expired token, deduping concurrent pre-flight refreshes", async () => {
    signIn("stale");
    const expired = tokenExpiringInMs(-1000);
    const results = await Promise.all([1, 2, 3].map(() => client.resolveAccessToken(expired)));
    expect(results).toEqual(["new-token", "new-token", "new-token"]);
    expect(refreshTokenMock).toHaveBeenCalledTimes(1);
  });
});
