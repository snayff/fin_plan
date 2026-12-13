import { describe, it, expect, mock } from "bun:test";
import { createQueryClient } from "@/lib/queryClient";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { mockApi } from "@/test/mockApi";

const mockShowError = mock((_msg: string) => {});
const api = mockApi({
  "POST /api/waterfall/income/:id/confirm": { id: "x" },
  "PATCH /api/waterfall/committed/:id": { id: "x" },
});

mock.module("@/lib/toast", () => ({
  showError: mockShowError,
  showSuccess: mock(() => {}),
}));

const { useConfirmWaterfallItem, useTierUpdateItem } = await import("./useWaterfall");

/** Build a QueryClient whose invalidateQueries records every invalidated key. */
function makeSpyClient() {
  const qc = createQueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const keys: unknown[][] = [];
  const orig = qc.invalidateQueries.bind(qc);
  qc.invalidateQueries = ((arg: any) => {
    if (arg?.queryKey) keys.push(arg.queryKey);
    return orig(arg);
  }) as typeof qc.invalidateQueries;
  return { qc, keys };
}

/** True if `keys` contains an entry deep-equal to (or prefix-matching) `key`. */
function hasKey(keys: unknown[][], key: unknown[]): boolean {
  return keys.some(
    (k) =>
      k.length >= key.length && key.every((seg, i) => JSON.stringify(k[i]) === JSON.stringify(seg))
  );
}

describe("useConfirmWaterfallItem optimistic", () => {
  it("bumps lastReviewedAt for the targeted row before server resolves", async () => {
    const qc = createQueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const before = new Date("2026-01-01T00:00:00.000Z");
    qc.setQueryData(
      ["waterfall", "tier-items", "income"],
      [{ id: "i1", name: "Salary", lastReviewedAt: before, amount: 100 }]
    );

    let resolveConfirm: (v: unknown) => void;
    api.mockImplementationOnce(() => new Promise((r) => (resolveConfirm = r)));

    const localWrapper = ({ children }: { children: any }) =>
      createElement(QueryClientProvider, { client: qc }, children);

    const { useConfirmWaterfallItem } = await import("./useWaterfall");
    const { result } = renderHook(() => useConfirmWaterfallItem("income", "i1"), {
      wrapper: localWrapper,
    });

    act(() => {
      result.current.mutate();
    });

    await waitFor(() => {
      const data = qc.getQueryData<any[]>(["waterfall", "tier-items", "income"]);
      const row = data?.find((r) => r.id === "i1");
      expect(new Date(row.lastReviewedAt).getTime()).toBeGreaterThan(before.getTime());
    });

    resolveConfirm!({});
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("POST /api/waterfall/income/:id/confirm", {
      params: { id: "i1" },
    });
  });
});

describe("useWaterfall cache invalidation (PERF-3)", () => {
  it("tier edit mutation invalidates the full cashflow set", async () => {
    const { qc, keys } = makeSpyClient();
    const localWrapper = ({ children }: { children: any }) =>
      createElement(QueryClientProvider, { client: qc }, children);

    const { result } = renderHook(() => useTierUpdateItem("committed", "c1"), {
      wrapper: localWrapper,
    });
    await act(async () => {
      await result.current.mutateAsync({ name: "New" });
    });
    expect(api).toHaveBeenCalledWith("PATCH /api/waterfall/committed/:id", {
      params: { id: "c1" },
      body: { name: "New" },
    });

    expect(hasKey(keys, ["cashflow", "projection"])).toBe(true);
    expect(hasKey(keys, ["cashflow", "month"])).toBe(true);
    expect(hasKey(keys, ["cashflow", "shortfall"])).toBe(true);
  });

  it("confirm mutation (useConfirmWaterfallItem) does NOT invalidate forecast/financial-summary/cashflow", async () => {
    const { qc, keys } = makeSpyClient();
    const localWrapper = ({ children }: { children: any }) =>
      createElement(QueryClientProvider, { client: qc }, children);

    const { result } = renderHook(() => useConfirmWaterfallItem("income", "i1"), {
      wrapper: localWrapper,
    });
    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(hasKey(keys, ["forecast"])).toBe(false);
    expect(hasKey(keys, ["waterfall", "financial-summary"])).toBe(false);
    expect(hasKey(keys, ["cashflow", "shortfall"])).toBe(false);
    // Review-state surfaces (summary + the tier-items row) still refresh.
    expect(hasKey(keys, ["waterfall", "summary"])).toBe(true);
    expect(hasKey(keys, ["waterfall", "tier-items", "income"])).toBe(true);
  });
});
