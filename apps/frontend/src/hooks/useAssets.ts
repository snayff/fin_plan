import { useQueries, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  assetsApiService,
  balanceEntriesApiService,
  type AccountItem,
  type BalanceOwnerKind,
} from "../services/assets.service.js";
import { showError } from "@/lib/toast";
import type { AssetType, AccountType } from "@finplan/shared";
import { queryKeys, ISA_ALLOWANCE_KEY } from "./queryKeys.js";
import { invalidateAssetDependents } from "./invalidation.js";

const ALL_ACCOUNT_TYPES: AccountType[] = [
  "Current",
  "Savings",
  "Pension",
  "StocksAndShares",
  "Other",
];

/**
 * Re-exported for existing consumers. Sourced from the central `queryKeys`
 * module; values are unchanged.
 */
export const ASSETS_QUERY_KEYS = {
  summary: queryKeys.assets.summary,
  assetsByType: queryKeys.assets.assetsByType,
  accountsByType: queryKeys.assets.accountsByType,
};

export function useAssetsSummary() {
  return useQuery({
    queryKey: ASSETS_QUERY_KEYS.summary,
    queryFn: assetsApiService.getSummary,
  });
}

export function useAssetsByType(type: AssetType, opts: { includeDisposed?: boolean } = {}) {
  return useQuery({
    queryKey: ASSETS_QUERY_KEYS.assetsByType(type, opts.includeDisposed),
    queryFn: () => assetsApiService.listAssetsByType(type, opts),
  });
}

export function useAccountsByType(type: AccountType, opts: { includeDisposed?: boolean } = {}) {
  return useQuery({
    queryKey: ASSETS_QUERY_KEYS.accountsByType(type, opts.includeDisposed),
    queryFn: () => assetsApiService.listAccountsByType(type, opts),
  });
}

export function useCreateAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: assetsApiService.createAsset,
    onSuccess: () => {
      invalidateAssetDependents(qc);
    },
    onError: (error: unknown) => {
      showError(error instanceof Error ? error.message : "Failed to create asset");
    },
  });
}

export function useUpdateAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      assetId,
      data,
    }: {
      assetId: string;
      data: Parameters<typeof assetsApiService.updateAsset>[1];
    }) => assetsApiService.updateAsset(assetId, data),
    onSuccess: () => {
      invalidateAssetDependents(qc);
    },
    onError: (error: unknown) => {
      showError(error instanceof Error ? error.message : "Failed to update asset");
    },
  });
}

export function useDeleteAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: assetsApiService.deleteAsset,
    onSuccess: () => {
      invalidateAssetDependents(qc);
    },
    onError: (error: unknown) => {
      showError(error instanceof Error ? error.message : "Failed to delete asset");
    },
  });
}

export function useRecordAssetBalance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      assetId,
      data,
    }: {
      assetId: string;
      data: Parameters<typeof assetsApiService.recordAssetBalance>[1];
    }) => assetsApiService.recordAssetBalance(assetId, data),
    onSuccess: () => {
      invalidateAssetDependents(qc);
    },
    onError: (error: unknown) => {
      showError(error instanceof Error ? error.message : "Failed to record balance");
    },
  });
}

export function useCreateAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: assetsApiService.createAccount,
    onSuccess: () => {
      invalidateAssetDependents(qc);
      void qc.invalidateQueries({ queryKey: ISA_ALLOWANCE_KEY });
    },
    onError: (error: unknown) => {
      showError(error instanceof Error ? error.message : "Failed to create account");
    },
  });
}

export function useUpdateAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      accountId,
      data,
    }: {
      accountId: string;
      data: Parameters<typeof assetsApiService.updateAccount>[1];
    }) => assetsApiService.updateAccount(accountId, data),
    onSuccess: () => {
      invalidateAssetDependents(qc);
      void qc.invalidateQueries({ queryKey: ISA_ALLOWANCE_KEY });
    },
    onError: (error: unknown) => {
      showError(error instanceof Error ? error.message : "Failed to update account");
    },
  });
}

export function useDeleteAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: assetsApiService.deleteAccount,
    onSuccess: () => {
      invalidateAssetDependents(qc);
      void qc.invalidateQueries({ queryKey: ISA_ALLOWANCE_KEY });
    },
    onError: (error: unknown) => {
      showError(error instanceof Error ? error.message : "Failed to delete account");
    },
  });
}

export function useRecordAccountBalance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      accountId,
      data,
    }: {
      accountId: string;
      data: Parameters<typeof assetsApiService.recordAccountBalance>[1];
    }) => assetsApiService.recordAccountBalance(accountId, data),
    onSuccess: () => {
      invalidateAssetDependents(qc);
    },
    onError: (error: unknown) => {
      showError(error instanceof Error ? error.message : "Failed to record balance");
    },
  });
}

type AssetRow = { id: string; lastReviewedAt: Date | string; [key: string]: unknown };

function bumpLastReviewedAt(
  prefix: typeof queryKeys.assets.assetsPrefix | typeof queryKeys.assets.accountsPrefix,
  qc: ReturnType<typeof useQueryClient>,
  id: string
) {
  const now = new Date();
  const all = qc.getQueriesData<AssetRow[]>({ queryKey: prefix });
  const snapshots = all.map(([key, data]) => ({ key, data }));
  for (const { key, data } of snapshots) {
    if (!Array.isArray(data)) continue;
    qc.setQueryData<AssetRow[]>(
      key,
      data.map((r) => (r.id === id ? { ...r, lastReviewedAt: now } : r))
    );
  }
  return snapshots;
}

export function useConfirmAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: assetsApiService.confirmAsset,
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: queryKeys.assets.assetsPrefix });
      const snapshots = bumpLastReviewedAt(queryKeys.assets.assetsPrefix, qc, id);
      return { snapshots };
    },
    onError: (error: unknown, _vars, ctx) => {
      if (ctx?.snapshots) {
        for (const { key, data } of ctx.snapshots) qc.setQueryData(key, data);
      }
      showError(error instanceof Error ? error.message : "Failed to confirm asset");
    },
    onSettled: () => {
      invalidateAssetDependents(qc);
    },
  });
}

/**
 * Fetch every active account across all types, flattened. Used by disposal-target
 * pickers (asset/account form "Proceeds go to" select).
 */
export function useAllAccounts(): { data: AccountItem[]; isLoading: boolean } {
  const queries = useQueries({
    queries: ALL_ACCOUNT_TYPES.map((type) => ({
      queryKey: ASSETS_QUERY_KEYS.accountsByType(type),
      queryFn: () => assetsApiService.listAccountsByType(type),
    })),
  });
  const isLoading = queries.some((q) => q.isLoading);
  const data = queries.flatMap((q) => q.data ?? []);
  return { data, isLoading };
}

export function useConfirmAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: assetsApiService.confirmAccount,
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: queryKeys.assets.accountsPrefix });
      const snapshots = bumpLastReviewedAt(queryKeys.assets.accountsPrefix, qc, id);
      return { snapshots };
    },
    onError: (error: unknown, _vars, ctx) => {
      if (ctx?.snapshots) {
        for (const { key, data } of ctx.snapshots) qc.setQueryData(key, data);
      }
      showError(error instanceof Error ? error.message : "Failed to confirm account");
    },
    onSettled: () => {
      invalidateAssetDependents(qc);
    },
  });
}

// ── Balance entries (valuation history) ─────────────────────────────────────

export function useBalanceHistory(kind: BalanceOwnerKind, ownerId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.assets.balanceHistory(kind, ownerId),
    queryFn: () => balanceEntriesApiService.list(kind, ownerId),
    enabled,
  });
}

export function useAddBalanceEntry(kind: BalanceOwnerKind, ownerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { value: number; date: string; note?: string | null }) =>
      balanceEntriesApiService.record(kind, ownerId, data),
    onSuccess: () => invalidateAssetDependents(qc),
    onError: (error: unknown) => {
      showError(error instanceof Error ? error.message : "Failed to add valuation");
    },
  });
}

export function useDeleteBalanceEntry(kind: BalanceOwnerKind, ownerId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (balanceId: string) => balanceEntriesApiService.remove(kind, ownerId, balanceId),
    onSuccess: () => invalidateAssetDependents(qc),
    onError: (error: unknown) => {
      showError(error instanceof Error ? error.message : "Failed to remove valuation");
    },
  });
}

/**
 * Applies an edited "current value" from an Edit form: corrects the latest valuation
 * in place (mirroring how a waterfall Amount edit rewrites the current period), or
 * records a first valuation dated today when the item has none.
 */
export function useSetCurrentValue(kind: BalanceOwnerKind) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      ownerId,
      latestBalanceId,
      value,
    }: {
      ownerId: string;
      latestBalanceId: string | null;
      value: number;
    }) =>
      latestBalanceId
        ? balanceEntriesApiService.update(kind, ownerId, latestBalanceId, { value })
        : balanceEntriesApiService.record(kind, ownerId, {
            value,
            date: new Date().toISOString().split("T")[0]!,
          }),
    onSuccess: () => invalidateAssetDependents(qc),
    onError: (error: unknown) => {
      showError(error instanceof Error ? error.message : "Failed to update value");
    },
  });
}
