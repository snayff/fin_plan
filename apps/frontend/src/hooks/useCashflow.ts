import { keepPreviousData, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { BulkUpdateLinkedAccountsInput, CashflowProjectionQuery } from "@finplan/shared";
import { queryKeys } from "./queryKeys";

export function useCashflowProjection(query: CashflowProjectionQuery = { monthCount: 12 }) {
  return useQuery({
    queryKey: queryKeys.cashflow.projection(query),
    // The query changes with the chosen window; keep the last result on screen
    // while the next one loads instead of dropping to a skeleton.
    placeholderData: keepPreviousData,
    queryFn: () =>
      api("GET /api/cashflow/projection", {
        query: {
          startYear: query.startYear,
          startMonth: query.startMonth,
          monthCount: query.monthCount,
        },
      }),
  });
}

export function useCashflowMonth(year: number, month: number, enabled = true) {
  return useQuery({
    queryKey: queryKeys.cashflow.month(year, month),
    queryFn: () => api("GET /api/cashflow/month", { query: { year, month } }),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useLinkableAccounts() {
  return useQuery({
    queryKey: queryKeys.cashflow.linkable,
    queryFn: () => api("GET /api/cashflow/linkable-accounts"),
  });
}

type LinkableAccount = { id: string; isCashflowLinked: boolean; [key: string]: unknown };

export function useUpdateLinkedAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      accountId,
      isCashflowLinked,
    }: {
      accountId: string;
      isCashflowLinked: boolean;
    }) =>
      api("PATCH /api/cashflow/linkable-accounts/:accountId", {
        params: { accountId },
        body: { isCashflowLinked },
      }),
    onMutate: async ({ accountId, isCashflowLinked }) => {
      await qc.cancelQueries({ queryKey: queryKeys.cashflow.linkable });
      const snapshot = qc.getQueryData<LinkableAccount[]>(queryKeys.cashflow.linkable);
      if (snapshot) {
        qc.setQueryData<LinkableAccount[]>(queryKeys.cashflow.linkable, (prev) =>
          (prev ?? []).map((a) => (a.id === accountId ? { ...a, isCashflowLinked } : a))
        );
      }
      return { snapshot };
    },
    onError: (_error: unknown, _vars, ctx) => {
      if (ctx?.snapshot) {
        qc.setQueryData(queryKeys.cashflow.linkable, ctx.snapshot);
      }
    },
    meta: {
      errorMessage: "Failed to update linked account",
      invalidates: [queryKeys.cashflow.all],
    },
  });
}

export function useBulkUpdateLinkedAccounts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: BulkUpdateLinkedAccountsInput) =>
      api("POST /api/cashflow/linkable-accounts/bulk", { body }),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: queryKeys.cashflow.linkable });
      const snapshot = qc.getQueryData<LinkableAccount[]>(queryKeys.cashflow.linkable);
      if (snapshot) {
        const updates = new Map(input.updates.map((u) => [u.accountId, u.isCashflowLinked]));
        qc.setQueryData<LinkableAccount[]>(queryKeys.cashflow.linkable, (prev) =>
          (prev ?? []).map((a) =>
            updates.has(a.id) ? { ...a, isCashflowLinked: updates.get(a.id)! } : a
          )
        );
      }
      return { snapshot };
    },
    onError: (_error: unknown, _vars, ctx) => {
      if (ctx?.snapshot) {
        qc.setQueryData(queryKeys.cashflow.linkable, ctx.snapshot);
      }
    },
    meta: {
      errorMessage: "Failed to update linked accounts",
      invalidates: [queryKeys.cashflow.all],
    },
  });
}
