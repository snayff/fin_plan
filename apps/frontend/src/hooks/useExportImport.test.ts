import { describe, it, expect, beforeEach, mock } from "bun:test";
import { act } from "@testing-library/react";
import { mockApi } from "@/test/mockApi";
import { createTestQueryClient, renderHookWithProviders } from "@/test/helpers/render";

const api = mockApi({
  "GET /api/households/export": { household: { name: "Test household" } },
  "POST /api/households/import": { success: true },
  "POST /api/households/validate-import": { valid: true },
  "GET /api/auth/me": { user: { id: "u1" } },
});

const authState = {
  accessToken: "tok",
  user: { activeHouseholdId: "h1" },
  setUser: mock(() => {}),
};
// The global test setup calls useAuthStore.setState/getState, so the mock must
// expose them. setState is a no-op here to keep authState stable for the file.
const useAuthStore: any = (sel: any) => sel(authState);
useAuthStore.setState = () => {};
useAuthStore.getState = () => authState;
mock.module("@/stores/authStore", () => ({ useAuthStore }));
mock.module("@/lib/toast", () => ({ showError: mock(() => {}), showSuccess: mock(() => {}) }));

const hooks = await import("./useExportImport");

beforeEach(() => {
  api.mockClear();
  authState.setUser.mockClear();
});

describe("useImportHousehold", () => {
  it("imports with the chosen mode, refreshes the auth user and purges stale cache", async () => {
    // gcTime kept so the seeded data would survive if the purge did not happen.
    const queryClient = createTestQueryClient();
    queryClient.setDefaultOptions({ queries: { gcTime: Infinity }, mutations: { retry: false } });
    queryClient.setQueryData(["waterfall", "summary"], { surplus: 100 });
    queryClient.setQueryData(["accounts"], [{ id: "ac1", name: "Old account" }]);
    const { result } = renderHookWithProviders(() => hooks.useImportHousehold(), {
      queryClient,
      router: false,
    });

    await act(async () => {
      await result.current.mutateAsync({ data: { household: {} }, mode: "create_new" });
    });

    expect(api).toHaveBeenCalledWith("POST /api/households/import", {
      query: { mode: "create_new" },
      body: { household: {} },
    });
    expect(api).toHaveBeenCalledWith("GET /api/auth/me", { token: "tok" });
    expect(authState.setUser).toHaveBeenCalled();
    expect(queryClient.getQueryData(["waterfall", "summary"])).toBeUndefined();
    expect(queryClient.getQueryData(["accounts"])).toBeUndefined();
  });
});

describe("useValidateImport", () => {
  it("posts the candidate payload for validation", async () => {
    const { result } = renderHookWithProviders(() => hooks.useValidateImport(), { router: false });
    await act(async () => {
      await result.current.mutateAsync({ some: "payload" });
    });
    expect(api).toHaveBeenCalledWith("POST /api/households/validate-import", {
      body: { some: "payload" },
    });
  });
});
