import { describe, it, expect, mock, beforeEach, spyOn } from "bun:test";
import { mockUser } from "../test/helpers/auth";

const refreshTokenMock = mock(() => Promise.resolve({ accessToken: "new-token", user: mockUser }));
mock.module("./session", () => ({ NO_SESSION: "NO_SESSION", refreshToken: refreshTokenMock }));

const { useAuthStore } = await import("../stores/authStore");
const { apiClient } = await import("./api");
// The refresh carries the user, so no request (e.g. GET /me) should follow it.
const fetchSpy = spyOn(globalThis, "fetch");

describe("ApiClient token refresh", () => {
  beforeEach(() => {
    (apiClient as any).csrfToken = null;
    (apiClient as any).isRefreshing = false;
    (apiClient as any).refreshPromise = null;
    refreshTokenMock.mockReset();
    refreshTokenMock.mockResolvedValue({ accessToken: "new-token", user: mockUser });
    fetchSpy.mockClear();
  });

  it("updates access token when user is already loaded", async () => {
    useAuthStore.setState({
      user: mockUser,
      accessToken: "old-token",
      isAuthenticated: true,
      authStatus: "authenticated",
    });

    const token = await (apiClient as any).handleTokenRefresh();

    expect(token).toBe("new-token");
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

    const token = await (apiClient as any).handleTokenRefresh();

    expect(token).toBe("new-token");
    expect(useAuthStore.getState().user).toEqual(mockUser);
    expect(useAuthStore.getState().accessToken).toBe("new-token");
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

function base64url(value: string): string {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function tokenExpiringInMs(ms: number): string {
  const exp = Math.floor((Date.now() + ms) / 1000);
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(JSON.stringify({ sub: "user-1", exp }));
  return `${header}.${body}.signature`;
}

describe("ApiClient.resolveAccessToken (proactive pre-flight)", () => {
  beforeEach(() => {
    (apiClient as any).csrfToken = null;
    (apiClient as any).isRefreshing = false;
    (apiClient as any).refreshPromise = null;
    refreshTokenMock.mockReset();
    refreshTokenMock.mockResolvedValue({ accessToken: "refreshed-token", user: mockUser });
  });

  it("returns null when no token is supplied and does not refresh", async () => {
    const result = await (apiClient as any).resolveAccessToken(null);
    expect(result).toBeNull();
    expect(refreshTokenMock).not.toHaveBeenCalled();
  });

  it("returns the same token when it is not near expiry", async () => {
    const token = tokenExpiringInMs(60 * 60 * 1000);
    useAuthStore.setState({
      user: mockUser,
      accessToken: token,
      isAuthenticated: true,
      authStatus: "authenticated",
    });

    const result = await (apiClient as any).resolveAccessToken(token);
    expect(result).toBe(token);
    expect(refreshTokenMock).not.toHaveBeenCalled();
  });

  it("refreshes and returns the new token when the supplied token is expired", async () => {
    useAuthStore.setState({
      user: mockUser,
      accessToken: "stale",
      isAuthenticated: true,
      authStatus: "authenticated",
    });
    const expired = tokenExpiringInMs(-1000);

    const result = await (apiClient as any).resolveAccessToken(expired);

    expect(result).toBe("refreshed-token");
    expect(refreshTokenMock).toHaveBeenCalledTimes(1);
  });

  it("dedupes concurrent pre-flight refreshes via handleTokenRefresh", async () => {
    useAuthStore.setState({
      user: mockUser,
      accessToken: "stale",
      isAuthenticated: true,
      authStatus: "authenticated",
    });
    const expired = tokenExpiringInMs(-1000);

    const [a, b, c] = await Promise.all([
      (apiClient as any).resolveAccessToken(expired),
      (apiClient as any).resolveAccessToken(expired),
      (apiClient as any).resolveAccessToken(expired),
    ]);

    expect(a).toBe("refreshed-token");
    expect(b).toBe("refreshed-token");
    expect(c).toBe("refreshed-token");
    expect(refreshTokenMock).toHaveBeenCalledTimes(1);
  });

  it("returns the original token when the token has no decodable exp", async () => {
    const opaque = "not-a-jwt";
    const result = await (apiClient as any).resolveAccessToken(opaque);
    expect(result).toBe(opaque);
    expect(refreshTokenMock).not.toHaveBeenCalled();
  });
});
