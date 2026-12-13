import { describe, it, expect, beforeEach, mock } from "bun:test";
import { waitFor, act } from "@testing-library/react";
import { mockApi } from "@/test/mockApi";
import { createTestQueryClient, renderHookWithProviders } from "@/test/helpers/render";

const api = mockApi({
  "GET /api/assets/summary": { grandTotal: 0 },
  "GET /api/assets/assets/:type": [{ id: "a1", lastReviewedAt: "2026-01-01" }],
  "GET /api/assets/accounts/:type": [{ id: "ac1", lastReviewedAt: "2026-01-01" }],
  "GET /api/assets/assets/:id/balances": [{ id: "b1" }],
});
const mockShowError = mock((_msg: string) => {});
mock.module("@/lib/toast", () => ({ showError: mockShowError, showSuccess: mock(() => {}) }));

const hooks = await import("./useAssets");
const { holdingHooks } = hooks;
const { queryKeys } = await import("./queryKeys");

type Mutation = { mutateAsync: (v?: any) => Promise<unknown> };

const render = <R>(hook: () => R, queryClient = createTestQueryClient()) =>
  renderHookWithProviders(hook, { queryClient, router: false });

async function run(result: { current: Mutation }, arg?: any) {
  await act(async () => {
    await result.current.mutateAsync(arg);
  });
}

beforeEach(() => {
  api.mockClear();
  mockShowError.mockClear();
});

describe("useAssets query hooks", () => {
  it.each<[string, () => { isSuccess: boolean }, unknown[]]>([
    ["useAssetsSummary", () => hooks.useAssetsSummary(), ["GET /api/assets/summary"]],
    [
      "asset useByType forwards type + options",
      () => holdingHooks.asset.useByType("Property", { includeDisposed: true }),
      [
        "GET /api/assets/assets/:type",
        { params: { type: "Property" }, query: { disposed: "true" } },
      ],
    ],
    [
      "account useByType forwards type",
      () => holdingHooks.account.useByType("Savings"),
      ["GET /api/assets/accounts/:type", { params: { type: "Savings" } }],
    ],
    [
      "useBalanceHistory loads the history for one owner",
      () => hooks.useBalanceHistory("asset", "a1"),
      ["GET /api/assets/assets/:id/balances", { params: { id: "a1" } }],
    ],
  ])("%s", async (_name, hook, call) => {
    const { result } = render(hook);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith(...(call as [any, any]));
  });

  it("useAllAccounts flattens every account type", async () => {
    const { result } = render(() => hooks.useAllAccounts());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    // One row per account type queried.
    expect(result.current.data.length).toBe(5);
  });

  it("useBalanceHistory stays idle when disabled", () => {
    render(() => hooks.useBalanceHistory("asset", "a1", false));
    expect(api).not.toHaveBeenCalled();
  });
});

describe("useAssets mutations call their routes", () => {
  const balance = (value: number) => ({ value, date: "2026-01-01" });
  it.each<[string, () => Mutation, unknown, string, unknown]>([
    [
      "asset create",
      () => holdingHooks.asset.useCreate(),
      { name: "House" },
      "POST /api/assets/assets",
      { body: { name: "House" } },
    ],
    [
      "asset update",
      () => holdingHooks.asset.useUpdate(),
      { id: "a1", data: { name: "x" } },
      "PATCH /api/assets/assets/:id",
      { params: { id: "a1" }, body: { name: "x" } },
    ],
    [
      "asset delete",
      () => holdingHooks.asset.useDelete(),
      "a1",
      "DELETE /api/assets/assets/:id",
      { params: { id: "a1" } },
    ],
    [
      "asset record balance",
      () => holdingHooks.asset.useRecordBalance(),
      { id: "a1", data: balance(1) },
      "POST /api/assets/assets/:id/balance",
      { params: { id: "a1" }, body: balance(1) },
    ],
    [
      "account create",
      () => holdingHooks.account.useCreate(),
      { name: "ISA" },
      "POST /api/assets/accounts",
      { body: { name: "ISA" } },
    ],
    [
      "account update",
      () => holdingHooks.account.useUpdate(),
      { id: "ac1", data: { name: "x" } },
      "PATCH /api/assets/accounts/:id",
      { params: { id: "ac1" }, body: { name: "x" } },
    ],
    [
      "account delete",
      () => holdingHooks.account.useDelete(),
      "ac1",
      "DELETE /api/assets/accounts/:id",
      { params: { id: "ac1" } },
    ],
    [
      "account record balance",
      () => holdingHooks.account.useRecordBalance(),
      { id: "ac1", data: balance(2) },
      "POST /api/assets/accounts/:id/balance",
      { params: { id: "ac1" }, body: balance(2) },
    ],
    [
      "account confirm",
      () => holdingHooks.account.useConfirm(),
      "ac1",
      "POST /api/assets/accounts/:id/confirm",
      { params: { id: "ac1" }, body: {} },
    ],
    [
      "useCloseAccount",
      () => hooks.useCloseAccount(),
      { id: "ac1", data: { transferToAccountId: null } },
      "POST /api/assets/accounts/:id/close",
      { params: { id: "ac1" }, body: { transferToAccountId: null } },
    ],
    [
      "useAddBalanceEntry",
      () => hooks.useAddBalanceEntry("account", "ac1"),
      balance(10),
      "POST /api/assets/accounts/:id/balance",
      { params: { id: "ac1" }, body: balance(10) },
    ],
    [
      "useDeleteBalanceEntry",
      () => hooks.useDeleteBalanceEntry("account", "ac1"),
      "b1",
      "DELETE /api/assets/accounts/:id/balances/:balanceId",
      { params: { id: "ac1", balanceId: "b1" } },
    ],
    [
      "useSetCurrentValue corrects the latest entry in place",
      () => hooks.useSetCurrentValue("asset"),
      { ownerId: "a1", latestBalanceId: "b1", value: 500 },
      "PATCH /api/assets/assets/:id/balances/:balanceId",
      { params: { id: "a1", balanceId: "b1" }, body: { value: 500 } },
    ],
    [
      "useSetCurrentValue records a first valuation when none exists",
      () => hooks.useSetCurrentValue("asset"),
      { ownerId: "a1", latestBalanceId: null, value: 500 },
      "POST /api/assets/assets/:id/balance",
      {
        params: { id: "a1" },
        body: { value: 500, date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
      },
    ],
  ])("%s", async (_name, hook, arg, route, opts) => {
    const { result } = render(hook);
    await run(result, arg);
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith(route as any, opts);
  });

  it("asset useCreate toasts the API error message on failure", async () => {
    api.mockRejectedValueOnce(new Error("Validation failed"));
    const { result } = render(() => holdingHooks.asset.useCreate());
    await act(async () => {
      await result.current.mutateAsync({ name: "X" } as any).catch(() => {});
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(mockShowError).toHaveBeenCalledWith("Validation failed");
  });

  it("refreshes everything derived from assets on an asset mutation", async () => {
    const qc = createTestQueryClient();
    const spy = mock(qc.invalidateQueries.bind(qc));
    qc.invalidateQueries = spy as typeof qc.invalidateQueries;
    const { result } = render(() => holdingHooks.asset.useCreate(), qc);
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
});

describe("asset useConfirm optimistic", () => {
  it("bumps lastReviewedAt for the targeted row before the server resolves, then confirms", async () => {
    const qc = createTestQueryClient();
    qc.setDefaultOptions({ queries: { gcTime: Infinity }, mutations: { retry: false } });
    const before = new Date("2026-01-01T00:00:00.000Z");
    qc.setQueryData(queryKeys.assets.assetsByType("Property"), [
      { id: "a1", name: "House", lastReviewedAt: before },
    ]);
    let resolveConfirm: (v: unknown) => void;
    api.mockImplementationOnce(() => new Promise((r) => (resolveConfirm = r)));
    const { result } = render(() => holdingHooks.asset.useConfirm(), qc);

    act(() => result.current.mutate("a1"));
    await waitFor(() => {
      const row = qc.getQueryData<any[]>(queryKeys.assets.assetsByType("Property"))?.[0];
      expect(new Date(row.lastReviewedAt).getTime()).toBeGreaterThan(before.getTime());
    });

    resolveConfirm!({});
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("POST /api/assets/assets/:id/confirm", {
      params: { id: "a1" },
      body: {},
    });
  });
});
