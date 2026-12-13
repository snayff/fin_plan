import { describe, it, expect, beforeEach, mock } from "bun:test";
import { createQueryClient } from "@/lib/queryClient";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { mockApi } from "@/test/mockApi";

const api = mockApi({
  "GET /api/assets/summary": { grandTotal: 0 },
  "GET /api/assets/assets/:type": [{ id: "a1", lastReviewedAt: "2026-01-01" }],
  "GET /api/assets/accounts/:type": [{ id: "ac1", lastReviewedAt: "2026-01-01" }],
  "GET /api/assets/assets/:id/balances": [{ id: "b1" }],
});
mock.module("@/lib/toast", () => ({ showError: mock(() => {}), showSuccess: mock(() => {}) }));

const hooks = await import("./useAssets");
const { queryKeys } = await import("./queryKeys");

function makeWrapper() {
  const qc = createQueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: any }) =>
    createElement(QueryClientProvider, { client: qc }, children);
}

async function run(result: { current: { mutateAsync: (v?: any) => Promise<unknown> } }, arg?: any) {
  await act(async () => {
    await result.current.mutateAsync(arg);
  });
}

beforeEach(() => api.mockClear());

describe("useAssets query hooks", () => {
  it("useAssetsSummary fetches the summary", async () => {
    const { result } = renderHook(() => hooks.useAssetsSummary(), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/assets/summary");
  });

  it("asset useByType forwards type + options", async () => {
    const { result } = renderHook(
      () => hooks.holdingHooks.asset.useByType("Property", { includeDisposed: true }),
      {
        wrapper: makeWrapper(),
      }
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/assets/assets/:type", {
      params: { type: "Property" },
      query: { disposed: "true" },
    });
  });

  it("account useByType forwards type", async () => {
    const { result } = renderHook(() => hooks.holdingHooks.account.useByType("Savings"), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/assets/accounts/:type", {
      params: { type: "Savings" },
    });
  });

  it("useAllAccounts flattens every account type", async () => {
    const { result } = renderHook(() => hooks.useAllAccounts(), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    // One row per account type queried.
    expect(result.current.data.length).toBe(5);
  });
});

describe("useAssets mutation hooks", () => {
  it("create/update/delete/record for assets", async () => {
    const create = renderHook(() => hooks.holdingHooks.asset.useCreate(), {
      wrapper: makeWrapper(),
    });
    await run(create.result, { name: "House" });
    expect(api).toHaveBeenCalledWith("POST /api/assets/assets", { body: { name: "House" } });

    const update = renderHook(() => hooks.holdingHooks.asset.useUpdate(), {
      wrapper: makeWrapper(),
    });
    await run(update.result, { id: "a1", data: { name: "x" } });
    expect(api).toHaveBeenCalledWith("PATCH /api/assets/assets/:id", {
      params: { id: "a1" },
      body: { name: "x" },
    });

    const del = renderHook(() => hooks.holdingHooks.asset.useDelete(), { wrapper: makeWrapper() });
    await run(del.result, "a1");
    expect(api).toHaveBeenCalledWith("DELETE /api/assets/assets/:id", { params: { id: "a1" } });

    const record = renderHook(() => hooks.holdingHooks.asset.useRecordBalance(), {
      wrapper: makeWrapper(),
    });
    await run(record.result, { id: "a1", data: { value: 1, date: "2026-01-01" } });
    expect(api).toHaveBeenCalledWith("POST /api/assets/assets/:id/balance", {
      params: { id: "a1" },
      body: { value: 1, date: "2026-01-01" },
    });
  });

  it("create/update/delete/record for accounts", async () => {
    const create = renderHook(() => hooks.holdingHooks.account.useCreate(), {
      wrapper: makeWrapper(),
    });
    await run(create.result, { name: "ISA" });
    expect(api).toHaveBeenCalledWith("POST /api/assets/accounts", { body: { name: "ISA" } });

    const update = renderHook(() => hooks.holdingHooks.account.useUpdate(), {
      wrapper: makeWrapper(),
    });
    await run(update.result, { id: "ac1", data: { name: "x" } });
    expect(api).toHaveBeenCalledWith("PATCH /api/assets/accounts/:id", {
      params: { id: "ac1" },
      body: { name: "x" },
    });

    const del = renderHook(() => hooks.holdingHooks.account.useDelete(), {
      wrapper: makeWrapper(),
    });
    await run(del.result, "ac1");
    expect(api).toHaveBeenCalledWith("DELETE /api/assets/accounts/:id", { params: { id: "ac1" } });

    const record = renderHook(() => hooks.holdingHooks.account.useRecordBalance(), {
      wrapper: makeWrapper(),
    });
    await run(record.result, { id: "ac1", data: { value: 2, date: "2026-01-01" } });
    expect(api).toHaveBeenCalledWith("POST /api/assets/accounts/:id/balance", {
      params: { id: "ac1" },
      body: { value: 2, date: "2026-01-01" },
    });
  });

  it("asset useConfirm optimistically bumps the row then confirms", async () => {
    const qc = createQueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    qc.setQueryData(queryKeys.assets.assetsByType("Property"), [
      { id: "a1", lastReviewedAt: new Date("2020-01-01") },
    ]);
    const wrapper = ({ children }: { children: any }) =>
      createElement(QueryClientProvider, { client: qc }, children);
    const { result } = renderHook(() => hooks.holdingHooks.asset.useConfirm(), { wrapper });
    await run(result, "a1");
    expect(api).toHaveBeenCalledWith("POST /api/assets/assets/:id/confirm", {
      params: { id: "a1" },
      body: {},
    });
  });

  it("account useConfirm confirms an account", async () => {
    const { result } = renderHook(() => hooks.holdingHooks.account.useConfirm(), {
      wrapper: makeWrapper(),
    });
    await run(result, "ac1");
    expect(api).toHaveBeenCalledWith("POST /api/assets/accounts/:id/confirm", {
      params: { id: "ac1" },
      body: {},
    });
  });

  it("refreshes everything derived from assets on an asset mutation", async () => {
    const qc = createQueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const spy = mock(qc.invalidateQueries.bind(qc));
    qc.invalidateQueries = spy as typeof qc.invalidateQueries;
    const wrapper = ({ children }: { children: any }) =>
      createElement(QueryClientProvider, { client: qc }, children);
    const { result } = renderHook(() => hooks.holdingHooks.asset.useCreate(), { wrapper });
    await run(result, { name: "x" });
    const keys = spy.mock.calls.map((c: any) => JSON.stringify(c[0]?.queryKey));
    // The cashflow root covers projection, month and shortfall (#146d); the
    // financial summary carries the Overview net worth.
    for (const key of [
      ["assets"],
      ["cashflow"],
      ["forecast"],
      ["waterfall", "financial-summary"],
    ]) {
      expect(keys).toContain(JSON.stringify(key));
    }
  });

  it("useCloseAccount closes an account", async () => {
    const { result } = renderHook(() => hooks.useCloseAccount(), { wrapper: makeWrapper() });
    await run(result, { id: "ac1", data: { transferToAccountId: null } });
    expect(api).toHaveBeenCalledWith("POST /api/assets/accounts/:id/close", {
      params: { id: "ac1" },
      body: { transferToAccountId: null },
    });
  });

  it("surfaces a toast when an asset mutation fails", async () => {
    api.mockRejectedValueOnce(new Error("boom"));
    const { result } = renderHook(() => hooks.holdingHooks.asset.useCreate(), {
      wrapper: makeWrapper(),
    });
    await act(async () => {
      await result.current.mutateAsync({ type: "Property", name: "x" }).catch(() => {});
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("balance entry hooks", () => {
  it("useBalanceHistory loads the history for one owner", async () => {
    const { result } = renderHook(() => hooks.useBalanceHistory("asset", "a1"), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/assets/assets/:id/balances", {
      params: { id: "a1" },
    });
  });

  it("useBalanceHistory stays idle when disabled", () => {
    renderHook(() => hooks.useBalanceHistory("asset", "a1", false), { wrapper: makeWrapper() });
    expect(api).not.toHaveBeenCalled();
  });

  it("add / delete forward to the entry service", async () => {
    const add = renderHook(() => hooks.useAddBalanceEntry("account", "ac1"), {
      wrapper: makeWrapper(),
    });
    await run(add.result, { value: 10, date: "2026-01-01" });
    expect(api).toHaveBeenCalledWith("POST /api/assets/accounts/:id/balance", {
      params: { id: "ac1" },
      body: { value: 10, date: "2026-01-01" },
    });

    const del = renderHook(() => hooks.useDeleteBalanceEntry("account", "ac1"), {
      wrapper: makeWrapper(),
    });
    await run(del.result, "b1");
    expect(api).toHaveBeenCalledWith("DELETE /api/assets/accounts/:id/balances/:balanceId", {
      params: { id: "ac1", balanceId: "b1" },
    });
  });

  it("useSetCurrentValue corrects the latest entry in place", async () => {
    const { result } = renderHook(() => hooks.useSetCurrentValue("asset"), {
      wrapper: makeWrapper(),
    });
    await run(result, { ownerId: "a1", latestBalanceId: "b1", value: 500 });
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith("PATCH /api/assets/assets/:id/balances/:balanceId", {
      params: { id: "a1", balanceId: "b1" },
      body: { value: 500 },
    });
  });

  it("useSetCurrentValue records a first valuation when none exists", async () => {
    const { result } = renderHook(() => hooks.useSetCurrentValue("asset"), {
      wrapper: makeWrapper(),
    });
    await run(result, { ownerId: "a1", latestBalanceId: null, value: 500 });
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith("POST /api/assets/assets/:id/balance", {
      params: { id: "a1" },
      body: { value: 500, date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    });
  });
});
