import { describe, it, expect, beforeEach, mock } from "bun:test";
import { createQueryClient } from "@/lib/queryClient";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { mockApi } from "@/test/mockApi";

// Every route the hooks call answers, so each queryFn / mutationFn resolves.
const api = mockApi({
  "GET /api/waterfall": { tiers: [] },
  "GET /api/waterfall/financial-summary": { netWorth: 0 },
  "GET /api/waterfall/subcategories/:tier": [{ id: "sub-1", name: "General" }],
  "GET /api/waterfall/income": [
    {
      id: "i1",
      name: "Salary",
      amount: 100,
      frequency: "yearly",
      lastReviewedAt: "2026-01-01",
      createdAt: "2026-01-01",
      periods: [],
    },
  ],
  "GET /api/waterfall/committed": [
    {
      id: "c1",
      name: "Rent",
      amount: 50,
      spendType: "monthly",
      lastReviewedAt: "2026-01-01",
      createdAt: "2026-01-01",
      periods: [],
    },
  ],
  "GET /api/waterfall/discretionary": [
    {
      id: "d1",
      name: "Food",
      amount: 30,
      spendType: "monthly",
      lastReviewedAt: "2026-01-01",
      createdAt: "2026-01-01",
      periods: [],
    },
  ],
  "GET /api/waterfall/periods/:itemType/:itemId": [{ id: "p1" }],
});
mock.module("@/lib/toast", () => ({ showError: mock(() => {}), showSuccess: mock(() => {}) }));

const hooks = await import("./useWaterfall");

function makeWrapper() {
  const qc = createQueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: any }) =>
    createElement(QueryClientProvider, { client: qc }, children);
}

beforeEach(() => api.mockClear());

// ─── Query hooks ────────────────────────────────────────────────────────────────

describe("useWaterfall query hooks", () => {
  it("useWaterfallSummary fetches the summary", async () => {
    const { result } = renderHook(() => hooks.useWaterfallSummary(), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/waterfall");
  });

  it("useFinancialSummary fetches the financial summary", async () => {
    const { result } = renderHook(() => hooks.useFinancialSummary(), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/waterfall/financial-summary");
  });

  it("useSubcategories fetches subcategories for a tier", async () => {
    const { result } = renderHook(() => hooks.useSubcategories("committed"), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/waterfall/subcategories/:tier", {
      params: { tier: "committed" },
    });
  });

  it.each(["income", "committed", "discretionary"] as const)(
    "useTierItems maps %s rows",
    async (tier) => {
      const { result } = renderHook(() => hooks.useTierItems(tier), { wrapper: makeWrapper() });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(result.current.data?.[0]).toHaveProperty("lastReviewedAt");
    }
  );

  it("useTierItems carries an income row's frequency through as its spendType", async () => {
    const { result } = renderHook(() => hooks.useTierItems("income"), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.[0]?.spendType).toBe("yearly");
  });

  it("usePeriods fetches periods for an item", async () => {
    const { result } = renderHook(() => hooks.usePeriods("income_source", "i1"), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/waterfall/periods/:itemType/:itemId", {
      params: { itemType: "income_source", itemId: "i1" },
    });
  });

  it("useFullWaterfall aggregates summary, subcategories and items", async () => {
    const { result } = renderHook(() => hooks.useFullWaterfall(), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.items.income.length).toBeGreaterThan(0);
    expect(result.current.isError).toBe(false);
  });
});

// ─── Mutation hooks ─────────────────────────────────────────────────────────────

async function runMutation(
  hookResult: { current: { mutateAsync: (v?: any) => Promise<unknown> } },
  arg?: any
) {
  await act(async () => {
    await hookResult.current.mutateAsync(arg);
  });
}

describe("useWaterfall mutation hooks", () => {
  it("useCreateItem maps income spendType to frequency and routes committed/discretionary", async () => {
    const inc = renderHook(() => hooks.useCreateItem("income"), { wrapper: makeWrapper() });
    await runMutation(inc.result, { spendType: "yearly", name: "Pay", amount: 1 });
    expect(api).toHaveBeenCalledWith("POST /api/waterfall/income", {
      body: { name: "Pay", amount: 1, frequency: "yearly" },
    });

    const com = renderHook(() => hooks.useCreateItem("committed"), { wrapper: makeWrapper() });
    await runMutation(com.result, { name: "Rent" });
    expect(api).toHaveBeenCalledWith("POST /api/waterfall/committed", { body: { name: "Rent" } });

    const dis = renderHook(() => hooks.useCreateItem("discretionary"), { wrapper: makeWrapper() });
    await runMutation(dis.result, { name: "Food" });
    expect(api).toHaveBeenCalledWith("POST /api/waterfall/discretionary", {
      body: { name: "Food" },
    });
  });

  it("useDeleteItem deletes per tier and rejects when no id is supplied", async () => {
    const ok = renderHook(() => hooks.useDeleteItem("committed", "c1"), { wrapper: makeWrapper() });
    await runMutation(ok.result);
    expect(api).toHaveBeenCalledWith("DELETE /api/waterfall/committed/:id", {
      params: { id: "c1" },
    });

    const noId = renderHook(() => hooks.useDeleteItem("income", ""), { wrapper: makeWrapper() });
    await act(async () => {
      await noId.result.current.mutateAsync().catch(() => {});
    });
    await waitFor(() => expect(noId.result.current.isError).toBe(true));
    expect(api).not.toHaveBeenCalledWith("DELETE /api/waterfall/income/:id", expect.anything());
  });

  it("useTierUpdateItem updates the targeted tier item", async () => {
    const { result } = renderHook(() => hooks.useTierUpdateItem("discretionary", "d1"), {
      wrapper: makeWrapper(),
    });
    await runMutation(result, { name: "x" });
    expect(api).toHaveBeenCalledWith("PATCH /api/waterfall/discretionary/:id", {
      params: { id: "d1" },
      body: { name: "x" },
    });
  });

  it("useTierUpdateItem sends an income item's spendType as its frequency", async () => {
    const { result } = renderHook(() => hooks.useTierUpdateItem("income", "i1"), {
      wrapper: makeWrapper(),
    });
    await runMutation(result, { spendType: "yearly", name: "Bonus" });
    expect(api).toHaveBeenCalledWith("PATCH /api/waterfall/income/:id", {
      params: { id: "i1" },
      body: { name: "Bonus", frequency: "yearly" },
    });
  });

  it("useCreateSubcategory creates a subcategory for the tier", async () => {
    const { result } = renderHook(() => hooks.useCreateSubcategory("income"), {
      wrapper: makeWrapper(),
    });
    await runMutation(result, "Bonuses");
    expect(api).toHaveBeenCalledWith("POST /api/waterfall/subcategories/:tier", {
      params: { tier: "income" },
      body: { name: "Bonuses" },
    });
  });

  it("period mutations call through with itemType/itemId context", async () => {
    const create = renderHook(() => hooks.useCreatePeriod("income_source", "i1"), {
      wrapper: makeWrapper(),
    });
    await runMutation(create.result, { amount: 5, startDate: "2026-01-01" });
    expect(api).toHaveBeenCalledWith("POST /api/waterfall/periods", {
      body: { amount: 5, startDate: "2026-01-01", itemType: "income_source", itemId: "i1" },
    });

    const update = renderHook(() => hooks.useUpdatePeriod("income_source", "i1"), {
      wrapper: makeWrapper(),
    });
    await runMutation(update.result, { id: "p1", data: { amount: 9 } });
    expect(api).toHaveBeenCalledWith("PATCH /api/waterfall/periods/:id", {
      params: { id: "p1" },
      body: { amount: 9 },
    });

    const del = renderHook(() => hooks.useDeletePeriod("income_source", "i1"), {
      wrapper: makeWrapper(),
    });
    await runMutation(del.result, "p1");
    expect(api).toHaveBeenCalledWith("DELETE /api/waterfall/periods/:id", { params: { id: "p1" } });
  });

  it("useDeleteAllWaterfall wipes all waterfall data", async () => {
    const { result } = renderHook(() => hooks.useDeleteAllWaterfall(), { wrapper: makeWrapper() });
    await runMutation(result);
    expect(api).toHaveBeenCalledWith("DELETE /api/waterfall/all", { body: { confirm: true } });
  });
});
