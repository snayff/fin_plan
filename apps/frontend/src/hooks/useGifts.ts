import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  BulkUpsertAllocationsInput,
  CreateGiftEventInput,
  CreateGiftPersonInput,
  SetGiftBudgetInput,
  SetGiftPlannerModeInput,
  UpdateGiftEventInput,
  UpdateGiftPersonInput,
  UpsertGiftAllocationInput,
} from "@finplan/shared";
import { queryKeys } from "@/hooks/queryKeys";
import { allWaterfallDependents } from "@/hooks/invalidation";

// ─── Queries ──────────────────────────────────────────────────────────────────

export function useGiftsState(year: number) {
  return useQuery({
    queryKey: queryKeys.gifts.state(year),
    queryFn: () => api("GET /api/gifts/state", { query: { year } }),
  });
}

export function useGiftPlannerSettings(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: queryKeys.gifts.settings,
    queryFn: () => api("GET /api/gifts/settings"),
    enabled: options?.enabled ?? true,
  });
}

export function useGiftPerson(id: string, year: number) {
  return useQuery({
    queryKey: queryKeys.gifts.person(id, year),
    queryFn: () => api("GET /api/gifts/people/:id", { params: { id }, query: { year } }),
    enabled: !!id,
  });
}

export function useGiftsUpcoming(year: number) {
  return useQuery({
    queryKey: queryKeys.gifts.upcoming(year),
    queryFn: () => api("GET /api/gifts/upcoming", { query: { year } }),
  });
}

export function useGiftsYears() {
  return useQuery({
    queryKey: queryKeys.gifts.years,
    queryFn: () => api("GET /api/gifts/years"),
  });
}

export function useConfigPeople(filter: "all" | "household" | "non-household", year: number) {
  return useQuery({
    queryKey: queryKeys.gifts.configPeople(filter, year),
    queryFn: () => api("GET /api/gifts/config/people", { query: { filter, year } }),
  });
}

export function useConfigEvents() {
  return useQuery({
    queryKey: queryKeys.gifts.configEvents,
    queryFn: () => api("GET /api/gifts/config/events"),
  });
}

export function useQuickAddMatrix(year: number) {
  return useQuery({
    queryKey: queryKeys.gifts.quickAddMatrix(year),
    queryFn: () => api("GET /api/gifts/config/quick-add-matrix", { query: { year } }),
  });
}

// ─── Person Mutations ─────────────────────────────────────────────────────────

export function useCreateGiftPerson() {
  return useMutation({
    mutationFn: (body: CreateGiftPersonInput) => api("POST /api/gifts/people", { body }),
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
    mutationFn: ({ id, data }: { id: string; data: UpdateGiftPersonInput }) =>
      api("PATCH /api/gifts/people/:id", { params: { id }, body: data }),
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
    mutationFn: (id: string) => api("DELETE /api/gifts/people/:id", { params: { id } }),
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
    mutationFn: (body: CreateGiftEventInput) => api("POST /api/gifts/events", { body }),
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
    mutationFn: ({ id, data }: { id: string; data: UpdateGiftEventInput }) =>
      api("PATCH /api/gifts/events/:id", { params: { id }, body: data }),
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
    mutationFn: (id: string) => api("DELETE /api/gifts/events/:id", { params: { id } }),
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
      data: UpsertGiftAllocationInput;
    }) =>
      api("PUT /api/gifts/allocations/:personId/:eventId/:year", {
        params: { personId, eventId, year },
        body: data,
      }),
    onMutate: async ({ personId, eventId, year, data }) => {
      const matrixKey = queryKeys.gifts.quickAddMatrix(year);
      await queryClient.cancelQueries({ queryKey: matrixKey });
      const snapshot = queryClient.getQueryData<QuickAddMatrix>(matrixKey);
      // Only patch the matrix when `planned` is actually changing — a spent-only or
      // date-only write must not optimistically zero the cell.
      const planned = data.planned;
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
    mutationFn: (body: BulkUpsertAllocationsInput) =>
      api("POST /api/gifts/allocations/bulk", { body }),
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
    mutationFn: ({ year, data }: { year: number; data: SetGiftBudgetInput }) =>
      api("PUT /api/gifts/budget/:year", { params: { year }, body: data }),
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
    mutationFn: (body: SetGiftPlannerModeInput) => api("PUT /api/gifts/mode", { body }),
    onMutate: async (data) => {
      const settingsKey = queryKeys.gifts.settings;
      await queryClient.cancelQueries({ queryKey: settingsKey });
      const snapshot = queryClient.getQueryData<{ mode?: string }>(settingsKey);
      if (snapshot) {
        queryClient.setQueryData(settingsKey, {
          ...snapshot,
          mode: data.mode,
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
    mutationFn: (year: number) =>
      api("DELETE /api/gifts/rollover-banner/:year", { params: { year } }),
    onSuccess: (_data, year) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.gifts.state(year) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.gifts.settings });
    },
    meta: { errorMessage: "Failed to dismiss rollover" },
  });
}
