import { describe, it, expect, mock } from "bun:test";
import { createQueryClient } from "@/lib/queryClient";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { mockApi } from "@/test/mockApi";

const api = mockApi({
  "GET /api/waterfall/subcategories/:tier/counts": { "sub-1": 3 },
  "PUT /api/waterfall/subcategories/:tier": [],
});

const mockShowError = mock((_msg: string) => {});

mock.module("@/lib/toast", () => ({
  showError: mockShowError,
  showSuccess: mock(() => {}),
}));

const { useSubcategoryCounts, useSaveSubcategories, useResetSubcategories } =
  await import("./useSubcategorySettings");

function wrapper({ children }: { children: any }) {
  const qc = createQueryClient({ defaultOptions: { queries: { retry: false } } });
  return createElement(QueryClientProvider, { client: qc }, children);
}

describe("useSubcategoryCounts", () => {
  it("fetches item counts for a tier", async () => {
    const { result } = renderHook(() => useSubcategoryCounts("income"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ "sub-1": 3 });
    expect(api).toHaveBeenCalledWith("GET /api/waterfall/subcategories/:tier/counts", {
      params: { tier: "income" },
    });
  });
});

describe("useSaveSubcategories", () => {
  it("calls saveSubcategories and invalidates queries", async () => {
    const { result } = renderHook(() => useSaveSubcategories(), { wrapper });

    await act(async () => {
      result.current.mutate({
        tier: "income",
        data: { subcategories: [{ name: "Other", sortOrder: 0 }], reassignments: [] },
      });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("PUT /api/waterfall/subcategories/:tier", {
      params: { tier: "income" },
      body: { subcategories: [{ name: "Other", sortOrder: 0 }], reassignments: [] },
    });
  });
});

describe("useResetSubcategories", () => {
  it("calls resetSubcategories", async () => {
    const { result } = renderHook(() => useResetSubcategories(), { wrapper });

    await act(async () => {
      result.current.mutate({ reassignments: [] });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("POST /api/waterfall/subcategories/reset", {
      body: { reassignments: [] },
    });
  });
});

describe("useSaveSubcategories onError", () => {
  it("calls showError on failure", async () => {
    api.mockRejectedValueOnce(new Error("Reassignment required"));
    mockShowError.mockClear();

    const { result } = renderHook(() => useSaveSubcategories(), { wrapper });
    await act(async () => {
      try {
        await result.current.mutateAsync({
          tier: "income",
          data: { subcategories: [], reassignments: [] },
        });
      } catch {
        /* expected */
      }
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(mockShowError).toHaveBeenCalledWith("Reassignment required");
  });
});
