import { describe, it, expect } from "bun:test";
import { createQueryClient } from "@/lib/queryClient";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { mockApi } from "@/test/mockApi";

const api = mockApi({
  "GET /api/waterfall/subcategories/:tier": ({ params }: { params: { tier: string } }) => [
    { id: "sub-1", tier: params.tier, name: "Housing", sortOrder: 0, isLocked: false },
    { id: "sub-2", tier: params.tier, name: "Utilities", sortOrder: 1, isLocked: false },
  ],
});
const { useSubcategories } = await import("./useWaterfall");

function wrapper({ children }: { children: any }) {
  const qc = createQueryClient({ defaultOptions: { queries: { retry: false } } });
  return createElement(QueryClientProvider, { client: qc }, children);
}

describe("useSubcategories", () => {
  it("fetches subcategories for a tier", async () => {
    const { result } = renderHook(() => useSubcategories("committed"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toHaveLength(2);
    expect(result.current.data![0]?.name).toBe("Housing");
    expect(api).toHaveBeenCalledWith("GET /api/waterfall/subcategories/:tier", {
      params: { tier: "committed" },
    });
  });

  it("returns undefined data while loading", () => {
    const { result } = renderHook(() => useSubcategories("income"), { wrapper });
    expect(result.current.isLoading).toBe(true);
    expect(result.current.data).toBeUndefined();
  });
});
