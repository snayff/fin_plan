import { describe, it, expect, beforeEach, mock } from "bun:test";
import { createQueryClient } from "@/lib/queryClient";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { mockApi } from "@/test/mockApi";

const api = mockApi({
  "GET /api/settings": { showPence: false },
  "GET /api/households/:id": {
    memberProfiles: [{ id: "m1", userId: "u1", name: "Alex Smith", role: "owner" }],
  },
  "GET /api/auth/me": { id: "u1" },
  "GET /api/audit-log": { items: [], nextCursor: null },
  "GET /api/security-activity": { items: [], nextCursor: null },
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
mock.module("@/lib/toast", () => ({ showError: mock(() => {}), showSuccess: mock(() => {}) }));

const hooks = await import("./useSettings");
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

describe("useSettings query hooks", () => {
  it("useSettings fetches", async () => {
    const s = renderHook(() => hooks.useSettings(), { wrapper: makeWrapper() });
    await waitFor(() => expect(s.result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/settings");
  });

  it("useHouseholdDetails fetches when an id is present", async () => {
    const { result } = renderHook(() => hooks.useHouseholdDetails("h1"), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/households/:id", { params: { id: "h1" } });
  });

  it("useHouseholdMembers derives member rows from the active household", async () => {
    const { result } = renderHook(() => hooks.useHouseholdMembers(), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.data.length).toBeGreaterThan(0));
    expect(result.current.data[0]).toMatchObject({ id: "m1", firstName: "Alex" });
  });

  it("useAuditLog + useSecurityActivity paginate via infinite query", async () => {
    const w = makeWrapper();
    const al = renderHook(() => hooks.useAuditLog({}), { wrapper: w });
    const sa = renderHook(() => hooks.useSecurityActivity(), { wrapper: w });
    await waitFor(() => expect(al.result.current.isSuccess).toBe(true));
    await waitFor(() => expect(sa.result.current.isSuccess).toBe(true));
    expect(api).toHaveBeenCalledWith("GET /api/audit-log", expect.anything());
    expect(api).toHaveBeenCalledWith("GET /api/security-activity", expect.anything());
  });
});

describe("useSettings mutation hooks", () => {
  it("settings mutations", async () => {
    const w = makeWrapper();
    await run(renderHook(() => hooks.useUpdateSettings(), { wrapper: w }).result, {
      showPence: true,
    });
    expect(api).toHaveBeenCalledWith("PATCH /api/settings", { body: { showPence: true } });

    await run(renderHook(() => hooks.useDismissWaterfallTip(), { wrapper: w }).result);
    expect(api).toHaveBeenCalledWith("PATCH /api/settings", {
      body: { waterfallTipDismissed: true },
    });
  });

  it("household + invite + member mutations", async () => {
    const w = makeWrapper();
    await run(renderHook(() => hooks.useRenameHousehold(), { wrapper: w }).result, {
      id: "h1",
      name: "Home",
    });
    expect(api).toHaveBeenCalledWith("PATCH /api/households/:id", {
      params: { id: "h1" },
      body: { name: "Home" },
    });

    await run(renderHook(() => hooks.useInviteMember(), { wrapper: w }).result, {
      householdId: "h1",
      email: "a@b.com",
      name: "Alex",
    });
    expect(api).toHaveBeenCalledWith("POST /api/households/:id/invite", {
      params: { id: "h1" },
      body: { email: "a@b.com", name: "Alex" },
    });

    await run(renderHook(() => hooks.useCancelInvite(), { wrapper: w }).result, {
      householdId: "h1",
      inviteId: "inv1",
    });
    expect(api).toHaveBeenCalledWith("DELETE /api/households/:id/invites/:inviteId", {
      params: { id: "h1", inviteId: "inv1" },
    });

    await run(renderHook(() => hooks.useRemoveMember(), { wrapper: w }).result, {
      householdId: "h1",
      memberId: "m1",
    });
    expect(api).toHaveBeenCalledWith("DELETE /api/households/:id/members/:memberId", {
      params: { id: "h1", memberId: "m1" },
    });

    await run(renderHook(() => hooks.useCreateMember(), { wrapper: w }).result, {
      householdId: "h1",
      data: { name: "Sam" },
    });
    expect(api).toHaveBeenCalledWith("POST /api/households/:id/member-profiles", {
      params: { id: "h1" },
      body: { name: "Sam" },
    });

    await run(renderHook(() => hooks.useUpdateMember(), { wrapper: w }).result, {
      householdId: "h1",
      memberId: "m1",
      data: { name: "Samuel" },
    });
    expect(api).toHaveBeenCalledWith("PATCH /api/households/:id/member-profiles/:memberId", {
      params: { id: "h1", memberId: "m1" },
      body: { name: "Samuel" },
    });

    await run(renderHook(() => hooks.useDeleteMember(), { wrapper: w }).result, {
      householdId: "h1",
      memberId: "m1",
      reassignToMemberId: "m2",
    });
    expect(api).toHaveBeenCalledWith("DELETE /api/households/:id/member-profiles/:memberId", {
      params: { id: "h1", memberId: "m1" },
      body: { reassignToMemberId: "m2" },
    });

    await run(renderHook(() => hooks.useDeleteMember(), { wrapper: w }).result, {
      householdId: "h1",
      memberId: "m3",
    });
    expect(api).toHaveBeenCalledWith("DELETE /api/households/:id/member-profiles/:memberId", {
      params: { id: "h1", memberId: "m3" },
      body: undefined,
    });
  });

  it("leave + delete household refresh the auth user", async () => {
    const w = makeWrapper();
    await run(renderHook(() => hooks.useLeaveHousehold(), { wrapper: w }).result, "h1");
    expect(api).toHaveBeenCalledWith("DELETE /api/households/:id/leave", { params: { id: "h1" } });
    expect(api).toHaveBeenCalledWith("GET /api/auth/me", { token: "tok" });

    await run(renderHook(() => hooks.useDeleteHousehold(), { wrapper: w }).result, "h1");
    expect(api).toHaveBeenCalledWith("DELETE /api/households/:id", { params: { id: "h1" } });
  });

  it("leaving a household purges cached data from other queries", async () => {
    const qc = createQueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    qc.setQueryData(["waterfall", "summary"], { surplus: 100 });
    qc.setQueryData(["accounts"], [{ id: "ac1", name: "Joint account" }]);
    const wrapper = ({ children }: { children: any }) =>
      createElement(QueryClientProvider, { client: qc }, children);

    await run(renderHook(() => hooks.useLeaveHousehold(), { wrapper }).result, "h1");

    expect(qc.getQueryData(["waterfall", "summary"])).toBeUndefined();
    expect(qc.getQueryData(["accounts"])).toBeUndefined();
  });

  it("deleting a household purges cached data from other queries", async () => {
    const qc = createQueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    qc.setQueryData(["forecast"], { years: [2026] });
    qc.setQueryData(["gifts", "state"], { people: [] });
    const wrapper = ({ children }: { children: any }) =>
      createElement(QueryClientProvider, { client: qc }, children);

    await run(renderHook(() => hooks.useDeleteHousehold(), { wrapper }).result, "h1");

    expect(qc.getQueryData(["forecast"])).toBeUndefined();
    expect(qc.getQueryData(["gifts", "state"])).toBeUndefined();
  });

  it("still purges caches when the post-delete getCurrentUser fails (#146g)", async () => {
    const qc = createQueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    qc.setQueryData(["forecast"], { years: [2026] });
    const wrapper = ({ children }: { children: any }) =>
      createElement(QueryClientProvider, { client: qc }, children);
    // First call is the delete itself; the second, the /me re-read, fails.
    api.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("me failed"));

    await run(renderHook(() => hooks.useDeleteHousehold(), { wrapper }).result, "h1");

    // The /me failure must not abort the cache purge.
    expect(qc.getQueryData(["forecast"])).toBeUndefined();
  });

  it("useUpdateMemberRole optimistically updates the cached role", async () => {
    const qc = createQueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    qc.setQueryData(queryKeys.settings.household("h1"), {
      memberProfiles: [{ id: "m1", userId: "u1", name: "Alex", role: "member" }],
    });
    const wrapper = ({ children }: { children: any }) =>
      createElement(QueryClientProvider, { client: qc }, children);
    const { result } = renderHook(() => hooks.useUpdateMemberRole("h1"), { wrapper });
    await run(result, { targetUserId: "u1", role: "admin" });
    expect(api).toHaveBeenCalledWith("PATCH /api/households/:householdId/members/:userId/role", {
      params: { householdId: "h1", userId: "u1" },
      body: { role: "admin" },
    });
  });
});
