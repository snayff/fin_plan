import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import { settingsService } from "@/services/settings.service";
import { snapshotService } from "@/services/snapshot.service";
import { householdService, type HouseholdDetails } from "@/services/household.service";
import { useAuthStore } from "@/stores/authStore";
import type {
  UpdateSettingsInput,
  AuditLogQuery,
  StalenessThresholds,
  AssignableRole,
} from "@finplan/shared";
import { fetchAuditLog, updateMemberRole } from "@/services/auditLog.service";
import { fetchSecurityActivity } from "@/services/securityActivity.service";
import { refreshHouseholdContext } from "@/lib/householdContext";
import { queryKeys } from "./queryKeys";
import { memberDependents, settingsDependents } from "./invalidation";

export function useSettings() {
  return useQuery({
    queryKey: queryKeys.settings.settings,
    queryFn: settingsService.getSettings,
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
    mutationFn: (data: UpdateSettingsInput) => settingsService.updateSettings(data),
    meta: {
      errorMessage: "Failed to save settings",
      invalidates: settingsDependents,
    },
  });
}

export function useSnapshots() {
  return useQuery({
    queryKey: queryKeys.settings.snapshots,
    queryFn: snapshotService.listSnapshots,
  });
}

export function useSnapshot(id: string | null) {
  return useQuery({
    queryKey: queryKeys.settings.snapshot(id ?? ""),
    queryFn: () => snapshotService.getSnapshot(id!),
    enabled: !!id,
  });
}

export function useCreateSnapshot() {
  return useMutation({
    mutationFn: (name: string) => snapshotService.createSnapshot({ name }),
    meta: {
      errorMessage: "Failed to create snapshot",
      invalidates: [queryKeys.settings.snapshots],
    },
  });
}

export function useRenameSnapshot() {
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      snapshotService.renameSnapshot(id, { name }),
    meta: {
      errorMessage: "Failed to rename snapshot",
      invalidates: [queryKeys.settings.snapshots],
    },
  });
}

export function useDeleteSnapshot() {
  return useMutation({
    mutationFn: (id: string) => snapshotService.deleteSnapshot(id),
    meta: {
      errorMessage: "Failed to delete snapshot",
      invalidates: [queryKeys.settings.snapshots],
    },
  });
}

export function useHouseholdDetails(householdId: string) {
  return useQuery({
    queryKey: queryKeys.settings.household(householdId),
    queryFn: () => householdService.getHouseholdDetails(householdId),
    enabled: !!householdId,
  });
}

export function useRenameHousehold() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      householdService.renameHousehold(id, name),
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
    }) => householdService.inviteMember(householdId, email, name),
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
      householdService.cancelInvite(householdId, inviteId),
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
      householdService.removeMember(householdId, memberId),
    onSuccess: (_data, { householdId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.household(householdId) });
    },
    meta: { errorMessage: "Failed to remove member" },
  });
}

export function useLeaveHousehold() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (householdId: string) => householdService.leaveHousehold(householdId),
    // Re-read the user and drop all cached data from the household we just left.
    onSuccess: () => refreshHouseholdContext(queryClient),
    meta: { errorMessage: "Failed to leave household" },
  });
}

export function useDeleteHousehold() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (householdId: string) => householdService.deleteHousehold(householdId),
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
      fetchAuditLog({
        ...filters,
        cursor: pageParam as string | undefined,
        limit: 50,
      }),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    initialPageParam: undefined as string | undefined,
  });
}

export function useSecurityActivity() {
  return useInfiniteQuery({
    queryKey: queryKeys.settings.securityActivity,
    queryFn: ({ pageParam }) =>
      fetchSecurityActivity({ cursor: pageParam as string | undefined, limit: 50 }),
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
    }) => householdService.createMember(householdId, data),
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
    }) => householdService.updateMember(householdId, memberId, data),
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
    }) => householdService.deleteMember(householdId, memberId, reassignToMemberId),
    onSuccess: (_data, { householdId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.household(householdId) });
    },
    meta: { errorMessage: "Failed to delete member", invalidates: memberDependents },
  });
}

export function useDismissWaterfallTip() {
  return useMutation({
    mutationFn: () => settingsService.dismissWaterfallTip(),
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
      updateMemberRole(targetUserId, role, householdId),
    onMutate: async ({ targetUserId, role }) => {
      const key = queryKeys.settings.household(householdId);
      await queryClient.cancelQueries({ queryKey: key });
      const snapshot = queryClient.getQueryData<HouseholdDetails>(key);
      if (snapshot) {
        queryClient.setQueryData<HouseholdDetails>(key, {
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
