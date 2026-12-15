import { describe, it, expect, mock } from "bun:test";
import { waitFor, act } from "@testing-library/react";
import { mockApi } from "@/test/mockApi";
import { createTestQueryClient, renderHookWithProviders } from "@/test/helpers/render";

const api = mockApi({
  "GET /api/cashflow/projection": { startingBalance: 1000, linkedAccountCount: 1 },
  "GET /api/cashflow/month": { year: 2026, month: 4, netChange: 500 },
  "GET /api/cashflow/linkable-accounts": [{ id: "acc-1", name: "Main Current" }],
  "PATCH /api/cashflow/linkable-accounts/:accountId": {},
});
const mockShowError = mock((_msg: string) => {});
mock.module("@/lib/toast", () => ({ showError: mockShowError, showSuccess: mock(() => {}) }));

const { useCashflowProjection, useCashflowMonth, useLinkableAccounts, useUpdateLinkedAccount } =
  await import("./useCashflow");
const { queryKeys } = await import("./queryKeys");

describe("useCashflow queries", () => {
  it.each<[string, () => { data: unknown }, unknown[], unknown]>([
    [
      "useCashflowProjection",
      () => useCashflowProjection(),
      ["GET /api/cashflow/projection", { query: { monthCount: 12 } }],
      { startingBalance: 1000, linkedAccountCount: 1 },
    ],
    [
      "useCashflowMonth",
      () => useCashflowMonth(2026, 4),
      ["GET /api/cashflow/month", { query: { year: 2026, month: 4 } }],
      { year: 2026, month: 4, netChange: 500 },
    ],
    [
      "useLinkableAccounts",
      () => useLinkableAccounts(),
      ["GET /api/cashflow/linkable-accounts"],
      [{ id: "acc-1", name: "Main Current" }],
    ],
  ])("%s fetches its route", async (_name, hook, call, data) => {
    const { result } = renderHookWithProviders(hook, { router: false });
    await waitFor(() => expect(result.current.data).toEqual(data));
    expect(api).toHaveBeenCalledWith(...(call as [any, any]));
  });
});

describe("useUpdateLinkedAccount optimistic", () => {
  function setup(accounts: { id: string; name: string; isCashflowLinked: boolean }[]) {
    const queryClient = createTestQueryClient();
    queryClient.setDefaultOptions({ queries: { gcTime: Infinity }, mutations: { retry: false } });
    queryClient.setQueryData(queryKeys.cashflow.linkable, accounts);
    const hook = renderHookWithProviders(() => useUpdateLinkedAccount(), {
      queryClient,
      router: false,
    });
    const linked = (id: string) =>
      queryClient.getQueryData<any[]>(queryKeys.cashflow.linkable)?.find((a) => a.id === id)
        ?.isCashflowLinked;
    return { ...hook, linked };
  }

  it("flips isCashflowLinked in cache before the server resolves", async () => {
    const { result, linked } = setup([
      { id: "a1", name: "Bank", isCashflowLinked: false },
      { id: "a2", name: "Cash", isCashflowLinked: true },
    ]);
    let resolveUpdate: (v: unknown) => void;
    api.mockImplementationOnce(() => new Promise((r) => (resolveUpdate = r)));

    act(() => result.current.mutate({ accountId: "a1", isCashflowLinked: true }));
    await waitFor(() => expect(linked("a1")).toBe(true));

    resolveUpdate!({});
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("PATCH /api/cashflow/linkable-accounts/:accountId", {
      params: { accountId: "a1" },
      body: { isCashflowLinked: true },
    });
  });

  it("rolls back the cache and shows an error toast when the mutation fails", async () => {
    const { result, linked } = setup([{ id: "a1", name: "Bank", isCashflowLinked: false }]);
    api.mockRejectedValueOnce(new Error("Server boom"));

    await act(async () => {
      await result.current.mutateAsync({ accountId: "a1", isCashflowLinked: true }).catch(() => {});
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(linked("a1")).toBe(false);
    expect(mockShowError).toHaveBeenCalledWith("Server boom");
  });
});
