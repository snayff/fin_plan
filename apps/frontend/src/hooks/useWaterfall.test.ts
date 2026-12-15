import { describe, it, expect, beforeEach, mock } from "bun:test";
import { waitFor, act } from "@testing-library/react";
import { mockApi } from "@/test/mockApi";
import { createTestQueryClient, renderHookWithProviders } from "@/test/helpers/render";

const row = (id: string, name: string, extra: Record<string, unknown>) => ({
  id,
  name,
  lastReviewedAt: "2026-01-01",
  createdAt: "2026-01-01",
  periods: [],
  ...extra,
});

// Every route the hooks call answers, so each queryFn / mutationFn resolves.
const api = mockApi({
  "GET /api/waterfall": { tiers: [] },
  "GET /api/waterfall/financial-summary": { netWorth: 0 },
  "GET /api/waterfall/subcategories/:tier": ({ params }: { params: { tier: string } }) => [
    { id: "sub-1", tier: params.tier, name: "Housing", sortOrder: 0, isLocked: false },
    { id: "sub-2", tier: params.tier, name: "Utilities", sortOrder: 1, isLocked: false },
  ],
  "GET /api/waterfall/income": [row("i1", "Salary", { amount: 100, frequency: "yearly" })],
  "GET /api/waterfall/committed": [row("c1", "Rent", { amount: 50, spendType: "monthly" })],
  "GET /api/waterfall/discretionary": [row("d1", "Food", { amount: 30, spendType: "monthly" })],
  "GET /api/waterfall/periods/:itemType/:itemId": [{ id: "p1" }],
  "POST /api/waterfall/income/:id/confirm": { id: "x" },
});
mock.module("@/lib/toast", () => ({ showError: mock(() => {}), showSuccess: mock(() => {}) }));

const hooks = await import("./useWaterfall");

type Mutation = { mutateAsync: (v?: any) => Promise<unknown> };

const render = <R>(hook: () => R, queryClient = createTestQueryClient()) =>
  renderHookWithProviders(hook, { queryClient, router: false });

async function run(result: { current: Mutation }, arg?: any) {
  await act(async () => {
    await result.current.mutateAsync(arg);
  });
}

/** A client whose invalidateQueries records every invalidated key. */
function makeSpyClient() {
  const qc = createTestQueryClient();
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

beforeEach(() => api.mockClear());

describe("useWaterfall query hooks", () => {
  it.each<[string, () => { isSuccess: boolean }, unknown[]]>([
    ["useWaterfallSummary", () => hooks.useWaterfallSummary(), ["GET /api/waterfall"]],
    [
      "useFinancialSummary",
      () => hooks.useFinancialSummary(),
      ["GET /api/waterfall/financial-summary"],
    ],
    [
      "usePeriods",
      () => hooks.usePeriods("income_source", "i1"),
      [
        "GET /api/waterfall/periods/:itemType/:itemId",
        { params: { itemType: "income_source", itemId: "i1" } },
      ],
    ],
  ])("%s fetches its route", async (_name, hook, call) => {
    const { result } = render(hook);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith(...(call as [any, any]));
  });

  it("useSubcategories is loading with no data, then fetches subcategories for a tier", async () => {
    const { result } = render(() => hooks.useSubcategories("committed"));
    expect(result.current.isLoading).toBe(true);
    expect(result.current.data).toBeUndefined();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toHaveLength(2);
    expect(result.current.data![0]?.name).toBe("Housing");
    expect(api).toHaveBeenCalledWith("GET /api/waterfall/subcategories/:tier", {
      params: { tier: "committed" },
    });
  });

  it.each(["income", "committed", "discretionary"] as const)(
    "useTierItems maps %s rows",
    async (tier) => {
      const { result } = render(() => hooks.useTierItems(tier));
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(result.current.data?.[0]).toHaveProperty("lastReviewedAt");
    }
  );

  it("useTierItems carries an income row's frequency through as its spendType", async () => {
    const { result } = render(() => hooks.useTierItems("income"));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.[0]?.spendType).toBe("yearly");
  });

  it("useFullWaterfall aggregates summary, subcategories and items", async () => {
    const { result } = render(() => hooks.useFullWaterfall());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.items.income.length).toBeGreaterThan(0);
    expect(result.current.isError).toBe(false);
  });
});

describe("useWaterfall mutations call their routes", () => {
  it.each<[string, () => Mutation, unknown, string, unknown]>([
    [
      "useCreateItem maps income spendType to frequency",
      () => hooks.useCreateItem("income"),
      { spendType: "yearly", name: "Pay", amount: 1 },
      "POST /api/waterfall/income",
      { body: { name: "Pay", amount: 1, frequency: "yearly" } },
    ],
    [
      "useCreateItem committed",
      () => hooks.useCreateItem("committed"),
      { name: "Rent" },
      "POST /api/waterfall/committed",
      { body: { name: "Rent" } },
    ],
    [
      "useCreateItem discretionary",
      () => hooks.useCreateItem("discretionary"),
      { name: "Food" },
      "POST /api/waterfall/discretionary",
      { body: { name: "Food" } },
    ],
    [
      "useDeleteItem",
      () => hooks.useDeleteItem("committed", "c1"),
      undefined,
      "DELETE /api/waterfall/committed/:id",
      { params: { id: "c1" } },
    ],
    [
      "useTierUpdateItem",
      () => hooks.useTierUpdateItem("discretionary", "d1"),
      { name: "x" },
      "PATCH /api/waterfall/discretionary/:id",
      { params: { id: "d1" }, body: { name: "x" } },
    ],
    [
      "useTierUpdateItem sends an income item's spendType as its frequency",
      () => hooks.useTierUpdateItem("income", "i1"),
      { spendType: "yearly", name: "Bonus" },
      "PATCH /api/waterfall/income/:id",
      { params: { id: "i1" }, body: { name: "Bonus", frequency: "yearly" } },
    ],
    [
      "useCreateSubcategory",
      () => hooks.useCreateSubcategory("income"),
      "Bonuses",
      "POST /api/waterfall/subcategories/:tier",
      { params: { tier: "income" }, body: { name: "Bonuses" } },
    ],
    [
      "useCreatePeriod adds itemType/itemId context",
      () => hooks.useCreatePeriod("income_source", "i1"),
      { amount: 5, startDate: "2026-01-01" },
      "POST /api/waterfall/periods",
      { body: { amount: 5, startDate: "2026-01-01", itemType: "income_source", itemId: "i1" } },
    ],
    [
      "useUpdatePeriod",
      () => hooks.useUpdatePeriod("income_source", "i1"),
      { id: "p1", data: { amount: 9 } },
      "PATCH /api/waterfall/periods/:id",
      { params: { id: "p1" }, body: { amount: 9 } },
    ],
    [
      "useDeletePeriod",
      () => hooks.useDeletePeriod("income_source", "i1"),
      "p1",
      "DELETE /api/waterfall/periods/:id",
      { params: { id: "p1" } },
    ],
    [
      "useDeleteAllWaterfall",
      () => hooks.useDeleteAllWaterfall(),
      undefined,
      "DELETE /api/waterfall/all",
      { body: { confirm: true } },
    ],
  ])("%s", async (_name, hook, arg, route, opts) => {
    const { result } = render(hook);
    await run(result, arg);
    expect(api).toHaveBeenCalledWith(route as any, opts);
  });

  it("useDeleteItem rejects when no id is supplied", async () => {
    const { result } = render(() => hooks.useDeleteItem("income", ""));
    await act(async () => {
      await result.current.mutateAsync().catch(() => {});
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api).not.toHaveBeenCalledWith("DELETE /api/waterfall/income/:id", expect.anything());
  });
});

describe("useConfirmWaterfallItem optimistic", () => {
  it("bumps lastReviewedAt for the targeted row before server resolves", async () => {
    const qc = createTestQueryClient();
    qc.setDefaultOptions({ queries: { gcTime: Infinity }, mutations: { retry: false } });
    const before = new Date("2026-01-01T00:00:00.000Z");
    const key = ["waterfall", "tier-items", "income"];
    qc.setQueryData(key, [{ id: "i1", name: "Salary", lastReviewedAt: before, amount: 100 }]);
    let resolveConfirm: (v: unknown) => void;
    api.mockImplementationOnce(() => new Promise((r) => (resolveConfirm = r)));
    const { result } = render(() => hooks.useConfirmWaterfallItem("income", "i1"), qc);

    act(() => result.current.mutate());
    await waitFor(() => {
      const row = qc.getQueryData<any[]>(key)?.find((r) => r.id === "i1");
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
    await run(render(() => hooks.useTierUpdateItem("committed", "c1"), qc).result, { name: "New" });
    expect(hasKey(keys, ["cashflow", "projection"])).toBe(true);
    expect(hasKey(keys, ["cashflow", "month"])).toBe(true);
    expect(hasKey(keys, ["cashflow", "shortfall"])).toBe(true);
  });

  it("confirm mutation does NOT invalidate forecast/financial-summary/cashflow", async () => {
    const { qc, keys } = makeSpyClient();
    await run(render(() => hooks.useConfirmWaterfallItem("income", "i1"), qc).result);
    expect(hasKey(keys, ["forecast"])).toBe(false);
    expect(hasKey(keys, ["waterfall", "financial-summary"])).toBe(false);
    expect(hasKey(keys, ["cashflow", "shortfall"])).toBe(false);
    // Review-state surfaces (summary + the tier-items row) still refresh.
    expect(hasKey(keys, ["waterfall", "summary"])).toBe(true);
    expect(hasKey(keys, ["waterfall", "tier-items", "income"])).toBe(true);
  });
});
