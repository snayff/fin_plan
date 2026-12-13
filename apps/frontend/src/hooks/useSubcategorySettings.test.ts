import { describe, it, expect, mock } from "bun:test";
import { waitFor, act } from "@testing-library/react";
import { mockApi } from "@/test/mockApi";
import { renderHookWithProviders } from "@/test/helpers/render";

const api = mockApi({
  "GET /api/waterfall/subcategories/:tier/counts": { "sub-1": 3 },
  "PUT /api/waterfall/subcategories/:tier": [],
});
const mockShowError = mock((_msg: string) => {});
mock.module("@/lib/toast", () => ({ showError: mockShowError, showSuccess: mock(() => {}) }));

const { useSubcategoryCounts, useSaveSubcategories, useResetSubcategories } =
  await import("./useSubcategorySettings");

const render = <R>(hook: () => R) => renderHookWithProviders(hook, { router: false });
const saveArg = {
  tier: "income" as const,
  data: { subcategories: [{ name: "Other", sortOrder: 0 }], reassignments: [] },
};

describe("useSubcategorySettings", () => {
  it("useSubcategoryCounts fetches item counts for a tier", async () => {
    const { result } = render(() => useSubcategoryCounts("income"));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ "sub-1": 3 });
    expect(api).toHaveBeenCalledWith("GET /api/waterfall/subcategories/:tier/counts", {
      params: { tier: "income" },
    });
  });

  it.each<[string, () => { mutateAsync: (v: any) => Promise<unknown> }, unknown, string, unknown]>([
    [
      "useSaveSubcategories",
      () => useSaveSubcategories(),
      saveArg,
      "PUT /api/waterfall/subcategories/:tier",
      { params: { tier: "income" }, body: saveArg.data },
    ],
    [
      "useResetSubcategories",
      () => useResetSubcategories(),
      { reassignments: [] },
      "POST /api/waterfall/subcategories/reset",
      { body: { reassignments: [] } },
    ],
  ])("%s calls its route", async (_name, hook, arg, route, opts) => {
    const { result } = render(hook);
    await act(async () => {
      await result.current.mutateAsync(arg);
    });
    expect(api).toHaveBeenCalledWith(route as any, opts);
  });

  it("useSaveSubcategories toasts the API error on failure", async () => {
    api.mockRejectedValueOnce(new Error("Reassignment required"));
    const { result } = render(() => useSaveSubcategories());
    await act(async () => {
      await result.current.mutateAsync(saveArg).catch(() => {});
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(mockShowError).toHaveBeenCalledWith("Reassignment required");
  });
});
