import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { giftsApi } from "@/services/gifts.service";
import { queryKeys } from "@/hooks/queryKeys";
import { allWaterfallDependents } from "@/hooks/invalidation";

// ─── Queries ──────────────────────────────────────────────────────────────────

export function useGiftsState(year: number) {
  return useQuery({
    queryKey: queryKeys.gifts.state(year),
    queryFn: () => giftsApi.getState(year),
  });
}

export function useGiftPlannerSettings(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: queryKeys.gifts.settings,
    queryFn: () => giftsApi.getSettings(),
    enabled: options?.enabled ?? true,
  });
}

export function useGiftPerson(id: string, year: number) {
  return useQuery({
    queryKey: queryKeys.gifts.person(id, year),
    queryFn: () => giftsApi.getPerson(id, year),
    enabled: !!id,
  });
}

export function useGiftsUpcoming(year: number) {
  return useQuery({
    queryKey: queryKeys.gifts.upcoming(year),
    queryFn: () => giftsApi.getUpcoming(year),
  });
}

export function useGiftsYears() {
  return useQuery({
    queryKey: queryKeys.gifts.years,
    queryFn: () => giftsApi.listYears(),
  });
}

export function useConfigPeople(filter: "all" | "household" | "non-household", year: number) {
  return useQuery({
    queryKey: queryKeys.gifts.configPeople(filter, year),
    queryFn: () => giftsApi.listConfigPeople(filter, year),
  });
}

export function useConfigEvents() {
  return useQuery({
    queryKey: queryKeys.gifts.configEvents,
    queryFn: () => giftsApi.listConfigEvents(),
  });
}

export function useQuickAddMatrix(year: number) {
  return useQuery({
    queryKey: queryKeys.gifts.quickAddMatrix(year),
    queryFn: () => giftsApi.getQuickAddMatrix(year),
  });
}

// ─── Person Mutations ─────────────────────────────────────────────────────────

export function useCreateGiftPerson() {
  return useMutation({
    mutationFn: (data: Parameters<typeof giftsApi.createPerson>[0]) => giftsApi.createPerson(data),
    // Adding a person changes the upcoming-gifts view (prefix matches all years).
    meta: {
      errorMessage: "Failed to add person",
      invalidates: [
        queryKeys.gifts.configPeoplePrefix,
        queryKeys.gifts.statePrefix,
        queryKeys.gifts.quickAddMatrixPrefix,
        queryKeys.gifts.upcomingPrefix,
      ],
    },
  });
}

export function useUpdateGiftPerson() {
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof giftsApi.updatePerson>[1] }) =>
      giftsApi.updatePerson(id, data),
    // Renaming a person updates how they appear in every gifts view.
    meta: {
      errorMessage: "Failed to update person",
      invalidates: [
        queryKeys.gifts.configPeoplePrefix,
        queryKeys.gifts.personPrefix,
        queryKeys.gifts.statePrefix,
        queryKeys.gifts.quickAddMatrixPrefix,
        queryKeys.gifts.upcomingPrefix,
      ],
    },
  });
}

export function useDeleteGiftPerson() {
  return useMutation({
    mutationFn: (id: string) => giftsApi.deletePerson(id),
    meta: {
      errorMessage: "Failed to delete person",
      invalidates: [
        queryKeys.gifts.configPeoplePrefix,
        queryKeys.gifts.statePrefix,
        queryKeys.gifts.quickAddMatrixPrefix,
        queryKeys.gifts.upcomingPrefix,
      ],
    },
  });
}

// ─── Event Mutations ──────────────────────────────────────────────────────────

export function useCreateGiftEvent() {
  return useMutation({
    mutationFn: (data: Parameters<typeof giftsApi.createEvent>[0]) => giftsApi.createEvent(data),
    meta: {
      errorMessage: "Failed to add event",
      invalidates: [
        queryKeys.gifts.configEvents,
        queryKeys.gifts.statePrefix,
        queryKeys.gifts.quickAddMatrixPrefix,
      ],
    },
  });
}

export function useUpdateGiftEvent() {
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof giftsApi.updateEvent>[1] }) =>
      giftsApi.updateEvent(id, data),
    meta: {
      errorMessage: "Failed to update event",
      invalidates: [
        queryKeys.gifts.configEvents,
        queryKeys.gifts.statePrefix,
        queryKeys.gifts.quickAddMatrixPrefix,
        queryKeys.gifts.upcomingPrefix,
      ],
    },
  });
}

export function useDeleteGiftEvent() {
  return useMutation({
    mutationFn: (id: string) => giftsApi.deleteEvent(id),
    meta: {
      errorMessage: "Failed to delete event",
      invalidates: [
        queryKeys.gifts.configEvents,
        queryKeys.gifts.statePrefix,
        queryKeys.gifts.quickAddMatrixPrefix,
        queryKeys.gifts.upcomingPrefix,
      ],
    },
  });
}

// ─── Allocation Mutations ─────────────────────────────────────────────────────

type QuickAddAllocation = { personId: string; eventId: string; planned: number };
type QuickAddMatrix = {
  people: { id: string; name: string; memberId: string | null }[];
  events: { id: string; name: string }[];
  allocations: QuickAddAllocation[];
  budget: { annual: number; currentPlanned: number };
};

export function useUpsertAllocation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      personId,
      eventId,
      year,
      data,
    }: {
      personId: string;
      eventId: string;
      year: number;
      data: Parameters<typeof giftsApi.upsertAllocation>[3];
    }) => giftsApi.upsertAllocation(personId, eventId, year, data),
    onMutate: async ({ personId, eventId, year, data }) => {
      const matrixKey = queryKeys.gifts.quickAddMatrix(year);
      await queryClient.cancelQueries({ queryKey: matrixKey });
      const snapshot = queryClient.getQueryData<QuickAddMatrix>(matrixKey);
      // Only patch the matrix when `planned` is actually changing — a spent-only or
      // date-only write must not optimistically zero the cell.
      const planned = (data as { planned?: number }).planned;
      if (snapshot?.allocations && planned !== undefined) {
        const others = snapshot.allocations.filter(
          (a) => !(a.personId === personId && a.eventId === eventId)
        );
        const updatedAllocations: QuickAddAllocation[] = [
          ...others,
          { personId, eventId, planned },
        ];
        const newPlannedTotal = updatedAllocations.reduce((sum, a) => sum + a.planned, 0);
        queryClient.setQueryData<QuickAddMatrix>(matrixKey, {
          ...snapshot,
          allocations: updatedAllocations,
          budget: { ...snapshot.budget, currentPlanned: newPlannedTotal },
        });
      }
      return { snapshot, year };
    },
    onError: (_error: unknown, _vars, ctx) => {
      if (ctx?.snapshot && ctx.year !== undefined) {
        queryClient.setQueryData(queryKeys.gifts.quickAddMatrix(ctx.year), ctx.snapshot);
      }
    },
    meta: { errorMessage: "Failed to update allocation" },
    onSettled: (_data, _err, { personId, year }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.gifts.state(year) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.gifts.quickAddMatrix(year) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.gifts.person(personId, year) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.gifts.upcoming(year) });
    },
  });
}

export function useBulkUpsertAllocations() {
  return useMutation({
    mutationFn: (data: Parameters<typeof giftsApi.bulkUpsert>[0]) => giftsApi.bulkUpsert(data),
    meta: {
      errorMessage: "Failed to update allocations",
      invalidates: [
        queryKeys.gifts.statePrefix,
        queryKeys.gifts.quickAddMatrixPrefix,
        queryKeys.gifts.personPrefix,
        queryKeys.gifts.upcomingPrefix,
      ],
    },
  });
}

// ─── Budget & Mode Mutations ──────────────────────────────────────────────────

export function useSetGiftBudget() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      year,
      data,
    }: {
      year: number;
      data: Parameters<typeof giftsApi.setBudget>[1];
    }) => giftsApi.setBudget(year, data),
    onSuccess: (_data, { year }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.gifts.state(year) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.gifts.quickAddMatrix(year) });
    },
    // The gift budget feeds a synced discretionary item, so the waterfall and
    // everything derived from it are stale.
    meta: { errorMessage: "Failed to update budget", invalidates: allWaterfallDependents },
  });
}

export function useSetGiftMode() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: Parameters<typeof giftsApi.setMode>[0]) => giftsApi.setMode(data),
    onMutate: async (data) => {
      const settingsKey = queryKeys.gifts.settings;
      await queryClient.cancelQueries({ queryKey: settingsKey });
      const snapshot = queryClient.getQueryData<{ mode?: string }>(settingsKey);
      if (snapshot) {
        queryClient.setQueryData(settingsKey, {
          ...snapshot,
          mode: (data as { mode?: string }).mode,
        });
      }
      return { snapshot };
    },
    onError: (_error: unknown, _vars, ctx) => {
      if (ctx?.snapshot) {
        queryClient.setQueryData(queryKeys.gifts.settings, ctx.snapshot);
      }
    },
    // Mode (synced vs manual) changes how gifts feed discretionary spend.
    meta: {
      errorMessage: "Failed to change mode",
      invalidates: [
        queryKeys.gifts.settings,
        queryKeys.gifts.statePrefix,
        queryKeys.gifts.years,
        ...allWaterfallDependents,
      ],
    },
  });
}

// ─── Rollover ─────────────────────────────────────────────────────────────────

export function useDismissRollover() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (year: number) => giftsApi.dismissRollover(year),
    onSuccess: (_data, year) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.gifts.state(year) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.gifts.settings });
    },
    meta: { errorMessage: "Failed to dismiss rollover" },
  });
}
