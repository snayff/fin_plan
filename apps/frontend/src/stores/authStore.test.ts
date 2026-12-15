import { describe, it, expect, mock, beforeEach, afterEach, jest } from "bun:test";
import { mockApi } from "../test/mockApi";
import { queryClient } from "../lib/queryClient";
import { SEARCH_RECENTS_STORAGE_PREFIX } from "../features/search/useSearchRecents";

const loginMock = mock(async (_opts: unknown): Promise<unknown> => undefined);
const logoutMock = mock(async (_opts: unknown): Promise<unknown> => undefined);
const refreshTokenMock = mock(async (): Promise<unknown> => undefined);

const api = mockApi({
  "POST /api/auth/login": (opts: unknown) => loginMock(opts),
  "POST /api/auth/logout": (opts: unknown) => logoutMock(opts),
});
mock.module("../lib/session", () => ({ NO_SESSION: "NO_SESSION", refreshToken: refreshTokenMock }));

const { useAuthStore } = await import("./authStore");
const { setAuthenticated, mockUser } = await import("../test/helpers/auth");
const { ApiError } = await import("../lib/api");
const { NO_SESSION } = await import("../lib/session");

function base64url(value: string): string {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function makeToken(claims: Record<string, unknown>): string {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  return `${header}.${base64url(JSON.stringify({ sub: "user-1", ...claims }))}.signature`;
}

const tokenExpiringInMs = (ms: number) => makeToken({ exp: Math.floor((Date.now() + ms) / 1000) });
const HOUR = 60 * 60 * 1000;

function expectSignedOut() {
  expect(useAuthStore.getState()).toMatchObject({
    user: null,
    accessToken: null,
    isAuthenticated: false,
    authStatus: "unauthenticated",
  });
}

function expectSignedIn(accessToken: string) {
  expect(useAuthStore.getState()).toMatchObject({
    user: mockUser,
    accessToken,
    isAuthenticated: true,
    authStatus: "authenticated",
  });
}

/**
 * Fires any due (fake) refresh timer, then lets the refresh promise chain
 * settle. setImmediate is not faked, so it runs only after every pending
 * microtask has drained: a deterministic flush, not a timed sleep.
 */
async function fireDueTimers(): Promise<void> {
  jest.advanceTimersByTime(1_000);
  await new Promise((r) => setImmediate(r));
}

beforeEach(() => {
  loginMock.mockReset();
  logoutMock.mockReset();
  refreshTokenMock.mockReset();
  api.mockClear();

  useAuthStore.setState({
    user: null,
    accessToken: null,
    isAuthenticated: false,
    authStatus: "initializing",
    isLoading: false,
    error: null,
  });
});

afterEach(() => {
  // Clear any scheduled refresh timers between tests so they don't bleed across.
  useAuthStore.getState().setUnauthenticated();
});

describe("useAuthStore", () => {
  it("has correct initial state", () => {
    expect(useAuthStore.getState()).toMatchObject({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      authStatus: "initializing",
      isLoading: false,
      error: null,
    });
  });

  it("setUser sets user, token and authenticated status, and clears error", () => {
    useAuthStore.setState({ error: "some error" });
    useAuthStore.getState().setUser(mockUser, "test-token");
    expectSignedIn("test-token");
    expect(useAuthStore.getState().error).toBeNull();
  });

  it("clearError clears the error state", () => {
    useAuthStore.setState({ error: "some error" });
    useAuthStore.getState().clearError();
    expect(useAuthStore.getState().error).toBeNull();
  });

  it("updateAccessToken updates the access token", () => {
    useAuthStore.getState().updateAccessToken("new-token");
    expect(useAuthStore.getState().accessToken).toBe("new-token");
  });

  describe("initializeAuth", () => {
    it("hydrates auth state from the refresh response alone", async () => {
      refreshTokenMock.mockResolvedValue({ accessToken: "new-access-token", user: mockUser });
      await useAuthStore.getState().initializeAuth();
      expectSignedIn("new-access-token");
      // One round-trip on cold start: no separate GET /me after the refresh.
      expect(api).not.toHaveBeenCalled();
    });

    it("treats a signed-out visit (no session) as unauthenticated without warning", async () => {
      const warn = mock(() => {});
      const original = console.warn;
      console.warn = warn;
      try {
        refreshTokenMock.mockRejectedValue(
          new ApiError({ message: "No session", code: NO_SESSION, statusCode: 204 })
        );
        await useAuthStore.getState().initializeAuth();
        expect(useAuthStore.getState().authStatus).toBe("unauthenticated");
        expect(warn).not.toHaveBeenCalled();
      } finally {
        console.warn = original;
      }
    });
  });

  describe("login", () => {
    const creds = { email: "test@test.com", password: "password123456" };

    it("sets isLoading during the request, then user and token on success", async () => {
      let loadingDuringRequest = false;
      loginMock.mockImplementation(async () => {
        loadingDuringRequest = useAuthStore.getState().isLoading;
        return { user: mockUser, accessToken: "access-token" };
      });

      await useAuthStore.getState().login(creds);

      expect(loadingDuringRequest).toBe(true);
      expect(api).toHaveBeenCalledWith("POST /api/auth/login", { body: creds });
      expectSignedIn("access-token");
      expect(useAuthStore.getState().isLoading).toBe(false);
    });

    it("sets error on failure and re-throws it for callers", async () => {
      const error = { message: "Invalid credentials" };
      loginMock.mockRejectedValue(error);

      await expect(
        useAuthStore.getState().login({ email: "test@test.com", password: "wrong" })
      ).rejects.toEqual(error);
      expect(useAuthStore.getState().error).toBe("Invalid credentials");
      expect(useAuthStore.getState().isLoading).toBe(false);
    });
  });

  describe("session end clears auth state and client caches", () => {
    const recentsKey = `${SEARCH_RECENTS_STORAGE_PREFIX}${mockUser.id}`;
    const seedCaches = () => {
      queryClient.setQueryData(["waterfall", "summary"], { surplus: 1234 });
      queryClient.setQueryData(["accounts"], [{ id: "ac1", name: "Current account" }]);
      localStorage.setItem(recentsKey, JSON.stringify([{ kind: "data", id: "ac1" }]));
    };
    const expectCachesCleared = () => {
      expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
      expect(localStorage.getItem(recentsKey)).toBeNull();
    };

    afterEach(() => {
      localStorage.clear();
      sessionStorage.clear();
      queryClient.clear();
    });

    it("logout posts with the access token, then signs out and empties caches", async () => {
      setAuthenticated();
      logoutMock.mockResolvedValue(undefined);
      seedCaches();

      await useAuthStore.getState().logout();

      expect(api).toHaveBeenCalledWith("POST /api/auth/logout", {
        body: {},
        token: "mock-access-token",
      });
      expectSignedOut();
      expectCachesCleared();
    });

    it("logout still signs out and clears caches when the API call fails", async () => {
      setAuthenticated();
      logoutMock.mockRejectedValue(new Error("Network error"));
      seedCaches();

      await useAuthStore.getState().logout();

      expectSignedOut();
      expectCachesCleared();
    });

    it("setUnauthenticated (e.g. session expiry) signs out and empties caches, including sessionStorage", () => {
      setAuthenticated();
      seedCaches();
      sessionStorage.setItem(`${SEARCH_RECENTS_STORAGE_PREFIX}other-user`, "[]");

      useAuthStore.getState().setUnauthenticated();

      expectSignedOut();
      expectCachesCleared();
      expect(sessionStorage.getItem(`${SEARCH_RECENTS_STORAGE_PREFIX}other-user`)).toBeNull();
    });

    it("signs out and clears caches when session restore fails on startup", async () => {
      refreshTokenMock.mockRejectedValue({ message: "Refresh failed" });
      seedCaches();

      await useAuthStore.getState().initializeAuth();

      expectSignedOut();
      expectCachesCleared();
    });

    it("signs out and clears caches when a scheduled token refresh fails", async () => {
      jest.useFakeTimers();
      try {
        setAuthenticated(mockUser, tokenExpiringInMs(HOUR));
        refreshTokenMock.mockRejectedValue({ message: "expired" });
        seedCaches();

        useAuthStore.getState().updateAccessToken(tokenExpiringInMs(50));
        await fireDueTimers();

        expect(useAuthStore.getState().authStatus).toBe("unauthenticated");
        expectCachesCleared();
      } finally {
        jest.useRealTimers();
      }
    });

    it("leaves non-user-data storage keys untouched", () => {
      setAuthenticated();
      localStorage.setItem("finplan.theme", "dark");
      useAuthStore.getState().setUnauthenticated();
      expect(localStorage.getItem("finplan.theme")).toBe("dark");
    });
  });

  describe("proactive refresh scheduling", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it("triggers refresh almost immediately when setUser receives a near-expiry token", async () => {
      const replacement = tokenExpiringInMs(HOUR);
      refreshTokenMock.mockResolvedValue({ accessToken: replacement });

      useAuthStore.getState().setUser(mockUser, tokenExpiringInMs(50));

      await fireDueTimers();
      expect(refreshTokenMock).toHaveBeenCalledTimes(1);
      expect(useAuthStore.getState().accessToken).toBe(replacement);
    });

    it("reschedules when updateAccessToken receives a new near-expiry token", async () => {
      refreshTokenMock.mockResolvedValue({ accessToken: tokenExpiringInMs(HOUR) });

      useAuthStore.getState().setUser(mockUser, tokenExpiringInMs(HOUR));
      useAuthStore.getState().updateAccessToken(tokenExpiringInMs(50));

      await fireDueTimers();
      expect(refreshTokenMock).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["the token has plenty of life left", () => tokenExpiringInMs(HOUR), false],
      ["the token has no exp claim (no infinite reschedule loop)", () => makeToken({}), false],
      ["setUnauthenticated cancelled the scheduled refresh", () => tokenExpiringInMs(50), true],
    ])("does not refresh when %s", async (_name, token, signOut) => {
      useAuthStore.getState().setUser(mockUser, token());
      if (signOut) useAuthStore.getState().setUnauthenticated();

      await fireDueTimers();
      expect(refreshTokenMock).not.toHaveBeenCalled();
    });
  });
});
