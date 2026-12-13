import { describe, it, expect, beforeEach, mock } from "bun:test";
import { waitFor, act } from "@testing-library/react";
import { mockApi } from "@/test/mockApi";
import { createTestQueryClient, renderHookWithProviders } from "@/test/helpers/render";

const page = (entries: unknown[]) => ({ entries, nextCursor: null });
const api = mockApi({
  "GET /api/settings": { showPence: false },
  "GET /api/households/:id": {
    memberProfiles: [{ id: "m1", userId: "u1", name: "Alex Smith", role: "owner" }],
  },
  "GET /api/auth/me": { id: "u1" },
  "GET /api/audit-log": page([{ id: "entry-1", actorName: "Test User", action: "update" }]),
  "GET /api/security-activity": page([{ id: "sa-1", action: "LOGIN_SUCCESS" }]),
});

const authState = {
  accessToken: "tok",
  user: { activeHouseholdId: "h1" },
  setUser: mock(() => {}),
};
// The global test setup calls useAuthStore.setState/getState, so the mock must
// expose them. setState is a no-op here to keep authState stable for the file.
const useAuthStore: any = (sel: any) => sel(authState);
useAuthStore.setState = () => {};
useAuthStore.getState = () => authState;
mock.module("@/stores/authStore", () => ({ useAuthStore }));
const mockShowError = mock((_msg: string) => {});
mock.module("@/lib/toast", () => ({ showError: mockShowError, showSuccess: mock(() => {}) }));

const hooks = await import("./useSettings");
const { getStalenessMonths, STALENESS_DEFAULTS } = hooks;
const { queryKeys } = await import("./queryKeys");

type Mutation = { mutateAsync: (v?: any) => Promise<unknown> };

const render = <R>(hook: () => R, queryClient = createTestQueryClient()) =>
  renderHookWithProviders(hook, { queryClient, router: false });

async function run(result: { current: Mutation }, arg?: any) {
  await act(async () => {
    await result.current.mutateAsync(arg);
  });
}

async function runFailing(result: { current: Mutation }, arg?: any) {
  await act(async () => {
    await result.current.mutateAsync(arg).catch(() => {});
  });
}

/** A client that keeps seeded cache data alive (no observer → gcTime 0 would drop it). */
function seededClient(seed: [readonly unknown[], unknown][]) {
  const qc = createTestQueryClient();
  qc.setDefaultOptions({
    queries: { retry: false, gcTime: Infinity },
    mutations: { retry: false },
  });
  for (const [key, data] of seed) qc.setQueryData(key, data);
  return qc;
}

beforeEach(() => {
  api.mockClear();
  mockShowError.mockClear();
});

describe("getStalenessMonths", () => {
  it("returns canonical defaults when no custom thresholds are set", () => {
    expect(getStalenessMonths(null, "income_source")).toBe(STALENESS_DEFAULTS.income_source);
    expect(getStalenessMonths(undefined, "committed_item")).toBe(STALENESS_DEFAULTS.committed_item);
    expect(getStalenessMonths({}, "account_item")).toBe(3);
  });

  it("honours a custom threshold for the requested item type", () => {
    const settings = { stalenessThresholds: { committed_item: 1, account_item: 24 } };
    expect(getStalenessMonths(settings, "committed_item")).toBe(1);
    expect(getStalenessMonths(settings, "account_item")).toBe(24);
    // Unset keys still fall back to defaults.
    expect(getStalenessMonths(settings, "income_source")).toBe(STALENESS_DEFAULTS.income_source);
  });
});

describe("useSettings query hooks", () => {
  it.each<[string, () => { isSuccess: boolean }, unknown[]]>([
    ["useSettings", () => hooks.useSettings(), ["GET /api/settings"]],
    [
      "useHouseholdDetails",
      () => hooks.useHouseholdDetails("h1"),
      ["GET /api/households/:id", { params: { id: "h1" } }],
    ],
  ])("%s fetches", async (_name, hook, call) => {
    const { result } = render(hook);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith(...(call as [any, any]));
  });

  it("useHouseholdMembers derives member rows from the active household", async () => {
    const { result } = render(() => hooks.useHouseholdMembers());
    await waitFor(() => expect(result.current.data.length).toBeGreaterThan(0));
    expect(result.current.data[0]).toMatchObject({ id: "m1", firstName: "Alex" });
  });

  it.each([
    ["useAuditLog", () => hooks.useAuditLog({}), "GET /api/audit-log", { actorName: "Test User" }],
    [
      "useSecurityActivity",
      () => hooks.useSecurityActivity(),
      "GET /api/security-activity",
      { action: "LOGIN_SUCCESS" },
    ],
  ] as const)("%s loads, then pages entries via infinite query", async (_n, hook, route, entry) => {
    const { result } = render(hook as () => ReturnType<typeof hooks.useAuditLog>);
    expect(result.current.isLoading).toBe(true);
    expect(result.current.data).toBeUndefined();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const pages = result.current.data?.pages ?? [];
    expect(pages).toHaveLength(1);
    expect(pages[0]!.entries).toHaveLength(1);
    expect(pages[0]!.entries[0]).toMatchObject(entry);
    expect(pages[0]!.nextCursor).toBeNull();
    expect(api).toHaveBeenCalledWith(route, { query: { cursor: undefined, limit: 50 } });
  });
});

describe("useSettings mutations call their routes", () => {
  it.each<[string, () => Mutation, unknown, string, unknown]>([
    [
      "useUpdateSettings",
      () => hooks.useUpdateSettings(),
      { showPence: true },
      "PATCH /api/settings",
      { body: { showPence: true } },
    ],
    [
      "useDismissWaterfallTip",
      () => hooks.useDismissWaterfallTip(),
      undefined,
      "PATCH /api/settings",
      { body: { waterfallTipDismissed: true } },
    ],
    [
      "useRenameHousehold",
      () => hooks.useRenameHousehold(),
      { id: "h1", name: "Home" },
      "PATCH /api/households/:id",
      { params: { id: "h1" }, body: { name: "Home" } },
    ],
    [
      "useInviteMember",
      () => hooks.useInviteMember(),
      { householdId: "h1", email: "a@b.com", name: "Alex" },
      "POST /api/households/:id/invite",
      { params: { id: "h1" }, body: { email: "a@b.com", name: "Alex" } },
    ],
    [
      "useCancelInvite",
      () => hooks.useCancelInvite(),
      { householdId: "h1", inviteId: "inv1" },
      "DELETE /api/households/:id/invites/:inviteId",
      { params: { id: "h1", inviteId: "inv1" } },
    ],
    [
      "useRemoveMember",
      () => hooks.useRemoveMember(),
      { householdId: "h1", memberId: "m1" },
      "DELETE /api/households/:id/members/:memberId",
      { params: { id: "h1", memberId: "m1" } },
    ],
    [
      "useCreateMember",
      () => hooks.useCreateMember(),
      { householdId: "h1", data: { name: "Sam" } },
      "POST /api/households/:id/member-profiles",
      { params: { id: "h1" }, body: { name: "Sam" } },
    ],
    [
      "useUpdateMember",
      () => hooks.useUpdateMember(),
      { householdId: "h1", memberId: "m1", data: { name: "Samuel" } },
      "PATCH /api/households/:id/member-profiles/:memberId",
      { params: { id: "h1", memberId: "m1" }, body: { name: "Samuel" } },
    ],
    [
      "useDeleteMember with reassignment",
      () => hooks.useDeleteMember(),
      { householdId: "h1", memberId: "m1", reassignToMemberId: "m2" },
      "DELETE /api/households/:id/member-profiles/:memberId",
      { params: { id: "h1", memberId: "m1" }, body: { reassignToMemberId: "m2" } },
    ],
    [
      "useDeleteMember without reassignment",
      () => hooks.useDeleteMember(),
      { householdId: "h1", memberId: "m3" },
      "DELETE /api/households/:id/member-profiles/:memberId",
      { params: { id: "h1", memberId: "m3" }, body: undefined },
    ],
    [
      "useUpdateMemberRole",
      () => hooks.useUpdateMemberRole("h1"),
      { targetUserId: "u1", role: "admin" },
      "PATCH /api/households/:householdId/members/:userId/role",
      { params: { householdId: "h1", userId: "u1" }, body: { role: "admin" } },
    ],
  ])("%s", async (_name, hook, arg, route, opts) => {
    const { result } = render(hook);
    await run(result, arg);
    expect(api).toHaveBeenCalledWith(route as any, opts);
  });

  it("useUpdateSettings toasts the API error message on failure", async () => {
    api.mockRejectedValueOnce(new Error("Save failed"));
    const { result } = render(() => hooks.useUpdateSettings());
    await runFailing(result, { surplusBenchmarkPct: 20 });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(mockShowError).toHaveBeenCalledWith("Save failed");
  });

  it("useUpdateMemberRole rolls the cached role back and toasts on error", async () => {
    const qc = seededClient([
      [
        queryKeys.settings.household("h1"),
        {
          memberProfiles: [
            { id: "m1", userId: "u1", name: "Alex", role: "member" },
            { id: "m2", userId: "u2", name: "Sam", role: "admin" },
          ],
        },
      ],
    ]);
    api.mockRejectedValueOnce(new Error("forbidden"));
    const { result } = render(() => hooks.useUpdateMemberRole("h1"), qc);
    await runFailing(result, { targetUserId: "u1", role: "admin" });
    await waitFor(() => expect(result.current.isError).toBe(true));
    const data = qc.getQueryData<any>(queryKeys.settings.household("h1"));
    expect(data.memberProfiles.find((m: any) => m.userId === "u1").role).toBe("member");
    expect(mockShowError).toHaveBeenCalledWith("forbidden");
  });
});

describe("leaving or deleting a household", () => {
  it.each<[string, () => Mutation, string]>([
    ["useLeaveHousehold", () => hooks.useLeaveHousehold(), "DELETE /api/households/:id/leave"],
    ["useDeleteHousehold", () => hooks.useDeleteHousehold(), "DELETE /api/households/:id"],
  ])(
    "%s calls its route, refreshes the auth user and purges cached data",
    async (_n, hook, route) => {
      const qc = seededClient([
        [["waterfall", "summary"], { surplus: 100 }],
        [["accounts"], [{ id: "ac1", name: "Joint account" }]],
        [["forecast"], { years: [2026] }],
        [["gifts", "state"], { people: [] }],
      ]);
      await run(render(hook, qc).result, "h1");
      expect(api).toHaveBeenCalledWith(route as any, { params: { id: "h1" } });
      expect(api).toHaveBeenCalledWith("GET /api/auth/me", { token: "tok" });
      for (const key of [
        ["waterfall", "summary"],
        ["accounts"],
        ["forecast"],
        ["gifts", "state"],
      ]) {
        expect(qc.getQueryData(key)).toBeUndefined();
      }
    }
  );

  it("still purges caches when the post-delete getCurrentUser fails (#146g)", async () => {
    const qc = seededClient([[["forecast"], { years: [2026] }]]);
    // First call is the delete itself; the second, the /me re-read, fails.
    api.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("me failed"));
    await run(render(() => hooks.useDeleteHousehold(), qc).result, "h1");
    // The /me failure must not abort the cache purge.
    expect(qc.getQueryData(["forecast"])).toBeUndefined();
  });
});
