import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuthStore } from "@/stores/authStore";
import type {
  UpdateSettingsInput,
  AuditLogQuery,
  StalenessThresholds,
  AssignableRole,
  HouseholdDetailResponse,
} from "@finplan/shared";
import { refreshHouseholdContext } from "@/lib/householdContext";
import { queryKeys } from "./queryKeys";
import { memberDependents, settingsDependents } from "./invalidation";

export function useSettings() {
  return useQuery({
    queryKey: queryKeys.settings.settings,
    queryFn: () => api("GET /api/settings"),
  });
}

/** Canonical staleness item types — must match stalenessThresholdsSchema keys. */
export type StalenessItemType = keyof StalenessThresholds;

/** Default staleness thresholds (months) per canonical item type. */
export const STALENESS_DEFAULTS: Required<StalenessThresholds> = {
  income_source: 12,
  committed_item: 6,
  discretionary_item: 12,
  asset_item: 12,
  account_item: 3,
};

/**
 * Resolve the staleness threshold (in months) for an item type, honouring the
 * user's custom thresholds and falling back to the canonical defaults.
 *
 * Consumers must use the canonical keys (income_source / committed_item /
 * discretionary_item / asset_item / account_item) — the legacy committed_bill /
 * discretionary_category keys never existed in the settings schema, so reading
 * them silently dropped user customisation.
 */
export function getStalenessMonths(
  settings: { stalenessThresholds?: StalenessThresholds | null } | null | undefined,
  itemType: StalenessItemType
): number {
  return settings?.stalenessThresholds?.[itemType] ?? STALENESS_DEFAULTS[itemType];
}

export function useUpdateSettings() {
  return useMutation({
    mutationFn: (body: UpdateSettingsInput) => api("PATCH /api/settings", { body }),
    meta: {
      errorMessage: "Failed to save settings",
      invalidates: settingsDependents,
    },
  });
}

export function useHouseholdDetails(householdId: string) {
  return useQuery({
    queryKey: queryKeys.settings.household(householdId),
    queryFn: () => api("GET /api/households/:id", { params: { id: householdId } }),
    enabled: !!householdId,
  });
}

export function useRenameHousehold() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      api("PATCH /api/households/:id", { params: { id }, body: { name } }),
    onSuccess: (_data, { id }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.household(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.householdsList });
    },
    meta: { errorMessage: "Failed to rename household" },
  });
}

export function useInviteMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      householdId,
      email,
      name,
    }: {
      householdId: string;
      email: string;
      name: string;
    }) =>
      api("POST /api/households/:id/invite", {
        params: { id: householdId },
        body: { email, name },
      }),
    onSuccess: (_data, { householdId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.household(householdId) });
    },
    meta: { errorMessage: "Failed to send invite" },
  });
}

export function useCancelInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ householdId, inviteId }: { householdId: string; inviteId: string }) =>
      api("DELETE /api/households/:id/invites/:inviteId", {
        params: { id: householdId, inviteId },
      }),
    onSuccess: (_data, { householdId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.household(householdId) });
    },
    meta: { errorMessage: "Failed to cancel invite" },
  });
}

export function useRemoveMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ householdId, memberId }: { householdId: string; memberId: string }) =>
      api("DELETE /api/households/:id/members/:memberId", {
        params: { id: householdId, memberId },
      }),
    onSuccess: (_data, { householdId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.household(householdId) });
    },
    meta: { errorMessage: "Failed to remove member" },
  });
}

export function useLeaveHousehold() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api("DELETE /api/households/:id/leave", { params: { id } }),
    // Re-read the user and drop all cached data from the household we just left.
    onSuccess: () => refreshHouseholdContext(queryClient),
    meta: { errorMessage: "Failed to leave household" },
  });
}

export function useDeleteHousehold() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api("DELETE /api/households/:id", { params: { id } }),
    // The user's activeHouseholdId is auto-cleared by the FK ON DELETE SET NULL,
    // so re-reading the user reflects the post-deletion state; then drop all
    // cached data from the deleted household.
    onSuccess: () => refreshHouseholdContext(queryClient),
    meta: { errorMessage: "Failed to delete household" },
  });
}

export function useAuditLog(filters: Omit<AuditLogQuery, "cursor" | "limit">) {
  return useInfiniteQuery({
    queryKey: queryKeys.settings.auditLog(filters),
    queryFn: ({ pageParam }) =>
      api("GET /api/audit-log", {
        query: { ...filters, cursor: pageParam as string | undefined, limit: 50 },
      }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    initialPageParam: undefined as string | undefined,
  });
}

export function useSecurityActivity() {
  return useInfiniteQuery({
    queryKey: queryKeys.settings.securityActivity,
    queryFn: ({ pageParam }) =>
      api("GET /api/security-activity", {
        query: { cursor: pageParam as string | undefined, limit: 50 },
      }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    initialPageParam: undefined as string | undefined,
  });
}

export function useHouseholdMembers() {
  const user = useAuthStore((s) => s.user);
  const householdId = user?.activeHouseholdId ?? "";
  const { data } = useHouseholdDetails(householdId);
  const members = data?.memberProfiles ?? [];
  return {
    data: members.map((m) => ({
      id: m.id,
      userId: m.userId,
      firstName: m.name.split(" ")[0] ?? m.name,
      name: m.name,
      role: m.role,
    })),
  };
}

export function useCreateMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      householdId,
      data,
    }: {
      householdId: string;
      data: { name: string; dateOfBirth?: string | null; retirementYear?: number | null };
    }) =>
      api("POST /api/households/:id/member-profiles", { params: { id: householdId }, body: data }),
    onSuccess: (_data, { householdId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.household(householdId) });
    },
    meta: { errorMessage: "Failed to add member", invalidates: memberDependents },
  });
}

export function useUpdateMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      householdId,
      memberId,
      data,
    }: {
      householdId: string;
      memberId: string;
      data: { name?: string; dateOfBirth?: string | null; retirementYear?: number | null };
    }) =>
      api("PATCH /api/households/:id/member-profiles/:memberId", {
        params: { id: householdId, memberId },
        body: data,
      }),
    onSuccess: (_data, { householdId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.household(householdId) });
    },
    meta: { errorMessage: "Failed to update member", invalidates: memberDependents },
  });
}

export function useDeleteMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      householdId,
      memberId,
      reassignToMemberId,
    }: {
      householdId: string;
      memberId: string;
      reassignToMemberId?: string;
    }) =>
      api("DELETE /api/households/:id/member-profiles/:memberId", {
        params: { id: householdId, memberId },
        body: reassignToMemberId ? { reassignToMemberId } : undefined,
      }),
    onSuccess: (_data, { householdId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.household(householdId) });
    },
    meta: { errorMessage: "Failed to delete member", invalidates: memberDependents },
  });
}

export function useDismissWaterfallTip() {
  return useMutation({
    mutationFn: () => api("PATCH /api/settings", { body: { waterfallTipDismissed: true } }),
    meta: {
      errorMessage: "Failed to dismiss tip",
      invalidates: [queryKeys.settings.settings],
    },
  });
}

export function useUpdateMemberRole(householdId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ targetUserId, role }: { targetUserId: string; role: AssignableRole }) =>
      api("PATCH /api/households/:householdId/members/:userId/role", {
        params: { householdId, userId: targetUserId },
        body: { role },
      }),
    onMutate: async ({ targetUserId, role }) => {
      const key = queryKeys.settings.household(householdId);
      await queryClient.cancelQueries({ queryKey: key });
      const snapshot = queryClient.getQueryData<HouseholdDetailResponse>(key);
      if (snapshot) {
        queryClient.setQueryData<HouseholdDetailResponse>(key, {
          ...snapshot,
          memberProfiles: snapshot.memberProfiles.map((m) =>
            m.userId === targetUserId ? { ...m, role } : m
          ),
        });
      }
      return { snapshot };
    },
    onError: (_error: unknown, _vars, ctx) => {
      if (ctx?.snapshot) {
        queryClient.setQueryData(queryKeys.settings.household(householdId), ctx.snapshot);
      }
    },
    meta: {
      errorMessage: "Failed to update role",
      invalidates: [queryKeys.settings.household(householdId)],
    },
  });
}
