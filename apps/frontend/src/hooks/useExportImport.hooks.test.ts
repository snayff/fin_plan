import { describe, it, expect, beforeEach, mock } from "bun:test";
import { createQueryClient } from "@/lib/queryClient";
import { renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { mockApi } from "@/test/mockApi";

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

function makeClient() {
  return createQueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function makeWrapper(qc: QueryClient) {
  return ({ children }: { children: any }) =>
    createElement(QueryClientProvider, { client: qc }, children);
}

beforeEach(() => {
  api.mockClear();
  authState.setUser.mockClear();
});

describe("useImportHousehold", () => {
  it("imports with the chosen mode and refreshes the auth user", async () => {
    const qc = makeClient();
    const { result } = renderHook(() => hooks.useImportHousehold(), {
      wrapper: makeWrapper(qc),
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
  });

  it("purges cached query data that predates the import", async () => {
    const qc = makeClient();
    qc.setQueryData(["waterfall", "summary"], { surplus: 100 });
    qc.setQueryData(["accounts"], [{ id: "ac1", name: "Old account" }]);
    const { result } = renderHook(() => hooks.useImportHousehold(), {
      wrapper: makeWrapper(qc),
    });

    await act(async () => {
      await result.current.mutateAsync({ data: { household: {} }, mode: "overwrite" });
    });

    expect(qc.getQueryData(["waterfall", "summary"])).toBeUndefined();
    expect(qc.getQueryData(["accounts"])).toBeUndefined();
  });
});

describe("useValidateImport", () => {
  it("posts the candidate payload for validation", async () => {
    const qc = makeClient();
    const { result } = renderHook(() => hooks.useValidateImport(), {
      wrapper: makeWrapper(qc),
    });

    await act(async () => {
      await result.current.mutateAsync({ some: "payload" });
    });

    expect(api).toHaveBeenCalledWith("POST /api/households/validate-import", {
      body: { some: "payload" },
    });
  });
});
