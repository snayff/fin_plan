import { useQueries, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  assetsApiService,
  balanceEntriesApiService,
  type AccountItem,
  type BalanceOwnerKind,
} from "../services/assets.service.js";
import { accountTypeSchema } from "@finplan/shared";
import type { AssetType, AccountType } from "@finplan/shared";
import { queryKeys } from "./queryKeys.js";
import { assetDependents, accountDependents } from "./invalidation.js";
import { todayISO } from "@/utils/dates";

export function useAssetsSummary() {
  return useQuery({
    queryKey: queryKeys.assets.summary,
    queryFn: assetsApiService.getSummary,
  });
}

export function useAssetsByType(type: AssetType, opts: { includeDisposed?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.assets.assetsByType(type, opts.includeDisposed),
    queryFn: () => assetsApiService.listAssetsByType(type, opts),
  });
}

export function useAccountsByType(type: AccountType, opts: { includeDisposed?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.assets.accountsByType(type, opts.includeDisposed),
    queryFn: () => assetsApiService.listAccountsByType(type, opts),
  });
}

export function useCreateAsset() {
  return useMutation({
    mutationFn: assetsApiService.createAsset,
    meta: { errorMessage: "Failed to create asset", invalidates: assetDependents },
  });
}

export function useUpdateAsset() {
  return useMutation({
    mutationFn: ({
      assetId,
      data,
    }: {
      assetId: string;
      data: Parameters<typeof assetsApiService.updateAsset>[1];
    }) => assetsApiService.updateAsset(assetId, data),
    meta: { errorMessage: "Failed to update asset", invalidates: assetDependents },
  });
}

export function useDeleteAsset() {
  return useMutation({
    mutationFn: assetsApiService.deleteAsset,
    meta: { errorMessage: "Failed to delete asset", invalidates: assetDependents },
  });
}

export function useRecordAssetBalance() {
  return useMutation({
    mutationFn: ({
      assetId,
      data,
    }: {
      assetId: string;
      data: Parameters<typeof assetsApiService.recordAssetBalance>[1];
    }) => assetsApiService.recordAssetBalance(assetId, data),
    meta: { errorMessage: "Failed to record balance", invalidates: assetDependents },
  });
}

export function useCreateAccount() {
  return useMutation({
    mutationFn: assetsApiService.createAccount,
    meta: { errorMessage: "Failed to create account", invalidates: accountDependents },
  });
}

export function useUpdateAccount() {
  return useMutation({
    mutationFn: ({
      accountId,
      data,
    }: {
      accountId: string;
      data: Parameters<typeof assetsApiService.updateAccount>[1];
    }) => assetsApiService.updateAccount(accountId, data),
    meta: { errorMessage: "Failed to update account", invalidates: accountDependents },
  });
}

export function useDeleteAccount() {
  return useMutation({
    mutationFn: assetsApiService.deleteAccount,
    meta: { errorMessage: "Failed to delete account", invalidates: accountDependents },
  });
}

export function useRecordAccountBalance() {
  return useMutation({
    mutationFn: ({
      accountId,
      data,
    }: {
      accountId: string;
      data: Parameters<typeof assetsApiService.recordAccountBalance>[1];
    }) => assetsApiService.recordAccountBalance(accountId, data),
    meta: { errorMessage: "Failed to record balance", invalidates: accountDependents },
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

/**
 * Confirming only bumps `lastReviewedAt`: no balance changes, so only the
 * asset lists (which show review state) are refreshed — not the summary,
 * forecast or cashflow.
 */
export function useConfirmAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: assetsApiService.confirmAsset,
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: queryKeys.assets.assetsPrefix });
      const snapshots = bumpLastReviewedAt(queryKeys.assets.assetsPrefix, qc, id);
      return { snapshots };
    },
    onError: (_error: unknown, _vars, ctx) => {
      if (ctx?.snapshots) {
        for (const { key, data } of ctx.snapshots) qc.setQueryData(key, data);
      }
    },
    meta: { errorMessage: "Failed to confirm asset", invalidates: [queryKeys.assets.assetsPrefix] },
  });
}

/**
 * Fetch every active account across all types, flattened. Used by disposal-target
 * pickers (asset/account form "Proceeds go to" select).
 */
export function useAllAccounts(): { data: AccountItem[]; isLoading: boolean } {
  const queries = useQueries({
    queries: accountTypeSchema.options.map((type) => ({
      queryKey: queryKeys.assets.accountsByType(type),
      queryFn: () => assetsApiService.listAccountsByType(type),
    })),
  });
  const isLoading = queries.some((q) => q.isLoading);
  const data = queries.flatMap((q) => q.data ?? []);
  return { data, isLoading };
}

/** Like {@link useConfirmAsset}: refreshes the account lists only. */
export function useConfirmAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: assetsApiService.confirmAccount,
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: queryKeys.assets.accountsPrefix });
      const snapshots = bumpLastReviewedAt(queryKeys.assets.accountsPrefix, qc, id);
      return { snapshots };
    },
    onError: (_error: unknown, _vars, ctx) => {
      if (ctx?.snapshots) {
        for (const { key, data } of ctx.snapshots) qc.setQueryData(key, data);
      }
    },
    meta: {
      errorMessage: "Failed to confirm account",
      invalidates: [queryKeys.assets.accountsPrefix],
    },
  });
}

// ── Balance entries (valuation history) ─────────────────────────────────────

/** Asset and account balances feed the same summaries; accounts also feed ISA/discretionary. */
function balanceDependents(kind: BalanceOwnerKind) {
  return kind === "asset" ? assetDependents : accountDependents;
}

export function useBalanceHistory(kind: BalanceOwnerKind, ownerId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.assets.balanceHistory(kind, ownerId),
    queryFn: () => balanceEntriesApiService.list(kind, ownerId),
    enabled,
  });
}

export function useAddBalanceEntry(kind: BalanceOwnerKind, ownerId: string) {
  return useMutation({
    mutationFn: (data: { value: number; date: string; note?: string | null }) =>
      balanceEntriesApiService.record(kind, ownerId, data),
    meta: { errorMessage: "Failed to add valuation", invalidates: balanceDependents(kind) },
  });
}

export function useDeleteBalanceEntry(kind: BalanceOwnerKind, ownerId: string) {
  return useMutation({
    mutationFn: (balanceId: string) => balanceEntriesApiService.remove(kind, ownerId, balanceId),
    meta: { errorMessage: "Failed to remove valuation", invalidates: balanceDependents(kind) },
  });
}

/**
 * Applies an edited "current value" from an Edit form: corrects the latest valuation
 * in place (mirroring how a waterfall Amount edit rewrites the current period), or
 * records a first valuation dated today when the item has none.
 */
export function useSetCurrentValue(kind: BalanceOwnerKind) {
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
        : balanceEntriesApiService.record(kind, ownerId, { value, date: todayISO() }),
    meta: { errorMessage: "Failed to update value", invalidates: balanceDependents(kind) },
  });
}
