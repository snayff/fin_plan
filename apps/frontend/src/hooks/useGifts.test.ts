import { describe, it, expect, beforeEach, mock } from "bun:test";
import { waitFor, act } from "@testing-library/react";
import { mockApi } from "@/test/mockApi";
import { createTestQueryClient, renderHookWithProviders } from "@/test/helpers/render";

const api = mockApi({
  "GET /api/gifts/state": { year: 2026 },
  "GET /api/gifts/settings": { mode: "synced" },
  "GET /api/gifts/people/:id": { person: { id: "p1" } },
  "GET /api/gifts/upcoming": { callouts: {}, groups: [] },
  "GET /api/gifts/years": [2026],
  "GET /api/gifts/config/people": [],
  "GET /api/gifts/config/events": [],
  "GET /api/gifts/config/quick-add-matrix": {
    people: [],
    events: [],
    allocations: [],
    budget: { annual: 0, currentPlanned: 0 },
  },
});
const mockShowError = mock((_msg: string) => {});
mock.module("@/lib/toast", () => ({ showError: mockShowError, showSuccess: mock(() => {}) }));

const hooks = await import("./useGifts");
const { queryKeys } = await import("./queryKeys");

type Hooks = typeof hooks;
type Mutation = { current: { mutateAsync: (v?: any) => Promise<unknown> } };

const render = <R>(hook: () => R, queryClient = createTestQueryClient()) =>
  renderHookWithProviders(hook, { queryClient, router: false });

async function run(result: Mutation, arg?: any) {
  await act(async () => {
    await result.current.mutateAsync(arg);
  });
}

async function runFailing(result: Mutation, arg?: any) {
  await act(async () => {
    await result.current.mutateAsync(arg).catch(() => {});
  });
}

/** A client that keeps seeded cache data alive (no observer → gcTime 0 would drop it). */
function seededClient(seed: [readonly unknown[], unknown][] = []) {
  const qc = createTestQueryClient();
  qc.setDefaultOptions({
    queries: { retry: false, gcTime: Infinity },
    mutations: { retry: false },
  });
  for (const [key, data] of seed) qc.setQueryData(key, data);
  return qc;
}

function spyInvalidations(qc: ReturnType<typeof createTestQueryClient>) {
  const keys: string[] = [];
  const orig = qc.invalidateQueries.bind(qc);
  qc.invalidateQueries = ((filters: any) => {
    keys.push(JSON.stringify(filters?.queryKey));
    return orig(filters);
  }) as typeof qc.invalidateQueries;
  return keys;
}

const matrix = () => ({
  people: [{ id: "p1", name: "Alex", memberId: null }],
  events: [{ id: "e1", name: "Birthday" }],
  allocations: [{ personId: "p1", eventId: "e1", planned: 20 }],
  budget: { annual: 500, currentPlanned: 20 },
});
const upsertArg = (planned: number) => ({
  personId: "p1",
  eventId: "e1",
  year: 2026,
  data: { planned },
});
const planned = (qc: ReturnType<typeof createTestQueryClient>) => {
  const data = qc.getQueryData<any>(queryKeys.gifts.quickAddMatrix(2026));
  return data?.allocations.find((a: any) => a.personId === "p1" && a.eventId === "e1")?.planned;
};

beforeEach(() => {
  api.mockClear();
  mockShowError.mockClear();
});

describe("queryKeys.gifts", () => {
  it("state key includes year; person key includes id and year", () => {
    expect(queryKeys.gifts.state(2026)).toEqual(["gifts", "state", 2026]);
    expect(queryKeys.gifts.person("p1", 2026)).toEqual(["gifts", "person", "p1", 2026]);
  });
});

describe("useGifts query hooks", () => {
  it.each<[string, () => { isSuccess: boolean }, unknown[]]>([
    [
      "useGiftsState",
      () => hooks.useGiftsState(2026),
      ["GET /api/gifts/state", { query: { year: 2026 } }],
    ],
    [
      "useGiftsUpcoming",
      () => hooks.useGiftsUpcoming(2026),
      ["GET /api/gifts/upcoming", { query: { year: 2026 } }],
    ],
    ["useGiftsYears", () => hooks.useGiftsYears(), ["GET /api/gifts/years"]],
    [
      "useConfigPeople",
      () => hooks.useConfigPeople("all", 2026),
      ["GET /api/gifts/config/people", { query: { filter: "all", year: 2026 } }],
    ],
    ["useConfigEvents", () => hooks.useConfigEvents(), ["GET /api/gifts/config/events"]],
    [
      "useQuickAddMatrix",
      () => hooks.useQuickAddMatrix(2026),
      ["GET /api/gifts/config/quick-add-matrix", { query: { year: 2026 } }],
    ],
  ])("%s fetches its route", async (_name, hook, call) => {
    const { result } = render(hook);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith(...(call as [any, any]));
  });

  it("useGiftPlannerSettings respects the enabled option", () => {
    const { result } = render(() => hooks.useGiftPlannerSettings({ enabled: false }));
    expect(result.current.fetchStatus).toBe("idle");
    expect(api).not.toHaveBeenCalled();
  });

  it("useGiftPerson is disabled with an empty id and enabled otherwise", async () => {
    const off = render(() => hooks.useGiftPerson("", 2026));
    expect(off.result.current.fetchStatus).toBe("idle");

    const on = render(() => hooks.useGiftPerson("p1", 2026));
    await waitFor(() => expect(on.result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/gifts/people/:id", {
      params: { id: "p1" },
      query: { year: 2026 },
    });
  });
});

describe("useGifts mutations call their routes", () => {
  it.each<[keyof Hooks, unknown, string, unknown]>([
    ["useCreateGiftPerson", { name: "Mum" }, "POST /api/gifts/people", { body: { name: "Mum" } }],
    [
      "useUpdateGiftPerson",
      { id: "p1", data: { name: "x" } },
      "PATCH /api/gifts/people/:id",
      { params: { id: "p1" }, body: { name: "x" } },
    ],
    ["useDeleteGiftPerson", "p1", "DELETE /api/gifts/people/:id", { params: { id: "p1" } }],
    ["useCreateGiftEvent", { name: "Bday" }, "POST /api/gifts/events", { body: { name: "Bday" } }],
    [
      "useUpdateGiftEvent",
      { id: "e1", data: { name: "x" } },
      "PATCH /api/gifts/events/:id",
      { params: { id: "e1" }, body: { name: "x" } },
    ],
    ["useDeleteGiftEvent", "e1", "DELETE /api/gifts/events/:id", { params: { id: "e1" } }],
    [
      "useBulkUpsertAllocations",
      { allocations: [] },
      "POST /api/gifts/allocations/bulk",
      { body: { allocations: [] } },
    ],
    [
      "useSetGiftBudget",
      { year: 2026, data: { annualBudget: 500 } },
      "PUT /api/gifts/budget/:year",
      { params: { year: 2026 }, body: { annualBudget: 500 } },
    ],
    [
      "useSetGiftMode",
      { mode: "independent" },
      "PUT /api/gifts/mode",
      { body: { mode: "independent" } },
    ],
    [
      "useDismissRollover",
      2026,
      "DELETE /api/gifts/rollover-banner/:year",
      { params: { year: 2026 } },
    ],
  ])("%s", async (name, arg, route, opts) => {
    const qc = seededClient([[queryKeys.gifts.settings, { mode: "synced" }]]);
    const { result } = render(() => (hooks[name] as () => Mutation["current"])(), qc);
    await run(result, arg);
    expect(api).toHaveBeenCalledWith(route as any, opts);
  });

  it("useCreateGiftPerson toasts the API error message on failure", async () => {
    api.mockRejectedValueOnce(new Error("Person already exists"));
    const { result } = render(() => hooks.useCreateGiftPerson());
    await runFailing(result, { name: "Test" });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(mockShowError).toHaveBeenCalledWith("Person already exists");
  });
});

describe("useUpsertAllocation", () => {
  it("updates the matrix optimistically before the server resolves, then calls the API", async () => {
    const qc = seededClient([[queryKeys.gifts.quickAddMatrix(2026), matrix()]]);
    let resolveUpsert: (v: unknown) => void;
    api.mockImplementationOnce(() => new Promise((r) => (resolveUpsert = r)));
    const { result } = render(() => hooks.useUpsertAllocation(), qc);

    act(() => result.current.mutate(upsertArg(75) as any));
    await waitFor(() => expect(planned(qc)).toBe(75));
    const optimistic = qc.getQueryData<any>(queryKeys.gifts.quickAddMatrix(2026));
    expect(optimistic.budget.currentPlanned).toBe(75);

    resolveUpsert!({});
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("PUT /api/gifts/allocations/:personId/:eventId/:year", {
      params: { personId: "p1", eventId: "e1", year: 2026 },
      body: { planned: 75 },
    });
  });

  it("rolls back the matrix on failure", async () => {
    const qc = seededClient([[queryKeys.gifts.quickAddMatrix(2026), matrix()]]);
    api.mockRejectedValueOnce(new Error("nope"));
    const { result } = render(() => hooks.useUpsertAllocation(), qc);
    await runFailing(result, upsertArg(75));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(planned(qc)).toBe(20);
    expect(qc.getQueryData<any>(queryKeys.gifts.quickAddMatrix(2026)).budget.currentPlanned).toBe(
      20
    );
  });

  it("invalidates only allocation-affected keys, not all gift queries", async () => {
    const qc = seededClient([
      [["gifts", "state", 2026], { sentinel: "state" }],
      [["gifts", "quickAddMatrix", 2026], { sentinel: "matrix" }],
      [["gifts", "person", "p1", 2026], { sentinel: "person" }],
      [["gifts", "upcoming", 2026], { sentinel: "upcoming" }],
      [["gifts", "settings"], { sentinel: "settings" }],
      [["gifts", "years"], { sentinel: "years" }],
      [["gifts", "configEvents"], { sentinel: "configEvents" }],
      [["gifts", "configPeople", "all", 2026], { sentinel: "configPeople" }],
    ]);
    const invalidated = spyInvalidations(qc);
    const { result } = render(() => hooks.useUpsertAllocation(), qc);
    await run(result, upsertArg(50));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(invalidated).not.toContain(JSON.stringify(["gifts"]));
    expect(invalidated).toContain(JSON.stringify(["gifts", "state", 2026]));
    expect(invalidated).toContain(JSON.stringify(["gifts", "quickAddMatrix", 2026]));
  });
});

describe("cross-page invalidation", () => {
  it.each<[keyof Hooks, unknown]>([
    ["useSetGiftBudget", { year: 2026, data: { annualBudget: 500 } }],
    ["useSetGiftMode", { mode: "independent" }],
  ])("%s invalidates waterfall/forecast/cashflow caches (#142)", async (name, arg) => {
    const qc = seededClient([[queryKeys.gifts.settings, { mode: "synced" }]]);
    const keys = spyInvalidations(qc);
    const { result } = render(() => (hooks[name] as () => Mutation["current"])(), qc);
    await run(result, arg);
    for (const key of [
      ["waterfall", "summary"],
      ["waterfall", "financial-summary"],
      ["forecast"],
      ["cashflow", "shortfall"],
    ]) {
      expect(keys).toContain(JSON.stringify(key));
    }
  });

  it("useCreateGiftPerson and useUpdateGiftPerson invalidate the upcoming view (#146c)", async () => {
    const qc = createTestQueryClient();
    const keys = spyInvalidations(qc);
    const c = render(() => hooks.useCreateGiftPerson(), qc);
    await run(c.result, { name: "Mum" });
    const u = render(() => hooks.useUpdateGiftPerson(), qc);
    await run(u.result, { id: "p1", data: { name: "Mummy" } });
    expect(keys.filter((k) => k === JSON.stringify(["gifts", "upcoming"])).length).toBe(2);
  });
});

describe("useSetGiftMode optimistic", () => {
  it("rolls the settings cache back on error", async () => {
    const qc = seededClient([[queryKeys.gifts.settings, { mode: "quick" }]]);
    api.mockRejectedValueOnce(new Error("denied"));
    const { result } = render(() => hooks.useSetGiftMode(), qc);
    await runFailing(result, { mode: "detailed" });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(qc.getQueryData<any>(queryKeys.gifts.settings)?.mode).toBe("quick");
  });
});
