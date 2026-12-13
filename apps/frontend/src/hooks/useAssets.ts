import { useQueries, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { QueryKey } from "@tanstack/react-query";
import {
  assetsApiService,
  balanceEntriesApiService,
  type AccountItem,
  type BalanceOwnerKind,
} from "../services/assets.service.js";
import { accountTypeSchema } from "@finplan/shared";
import type {
  AssetType,
  AccountType,
  AssetItem,
  CreateAssetInput,
  UpdateAssetInput,
  RecordAssetBalanceInput,
  CreateAccountInput,
  UpdateAccountInput,
  RecordAccountBalanceInput,
  CloseAccountInput,
} from "@finplan/shared";
import { queryKeys } from "./queryKeys.js";
import { assetDependents, accountDependents } from "./invalidation.js";
import { todayISO } from "@/utils/dates";

export function useAssetsSummary() {
  return useQuery({
    queryKey: queryKeys.assets.summary,
    queryFn: assetsApiService.getSummary,
  });
}

/** A holding is an asset or an account: the two share one set of hooks. */
export type HoldingKind = "asset" | "account";

/** The types each kind of holding uses on the wire. */
export interface HoldingTypes {
  asset: {
    type: AssetType;
    item: AssetItem;
    create: CreateAssetInput;
    update: UpdateAssetInput;
    record: RecordAssetBalanceInput;
  };
  account: {
    type: AccountType;
    item: AccountItem;
    create: CreateAccountInput;
    update: UpdateAccountInput;
    record: RecordAccountBalanceInput;
  };
}

interface HoldingApi<K extends HoldingKind> {
  noun: string;
  list: (
    type: HoldingTypes[K]["type"],
    opts: { includeDisposed?: boolean }
  ) => Promise<HoldingTypes[K]["item"][]>;
  create: (data: HoldingTypes[K]["create"]) => Promise<unknown>;
  update: (id: string, data: HoldingTypes[K]["update"]) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
  record: (id: string, data: HoldingTypes[K]["record"]) => Promise<unknown>;
  confirm: (id: string) => Promise<unknown>;
  listKey: (type: HoldingTypes[K]["type"], includeDisposed?: boolean) => QueryKey;
  /** Every list of this kind, whatever the type or filter. */
  listPrefix: QueryKey;
  /** What a change to this kind's balances can move. */
  dependents: readonly QueryKey[];
}

// The service is called through arrows (not captured) so a test's module mock
// of it is picked up.
const HOLDING_API: { [K in HoldingKind]: HoldingApi<K> } = {
  asset: {
    noun: "asset",
    list: (type, opts) => assetsApiService.listAssetsByType(type, opts),
    create: (data) => assetsApiService.createAsset(data),
    update: (id, data) => assetsApiService.updateAsset(id, data),
    remove: (id) => assetsApiService.deleteAsset(id),
    record: (id, data) => assetsApiService.recordAssetBalance(id, data),
    confirm: (id) => assetsApiService.confirmAsset(id),
    listKey: queryKeys.assets.assetsByType,
    listPrefix: queryKeys.assets.assetsPrefix,
    dependents: assetDependents,
  },
  account: {
    noun: "account",
    list: (type, opts) => assetsApiService.listAccountsByType(type, opts),
    create: (data) => assetsApiService.createAccount(data),
    update: (id, data) => assetsApiService.updateAccount(id, data),
    remove: (id) => assetsApiService.deleteAccount(id),
    record: (id, data) => assetsApiService.recordAccountBalance(id, data),
    confirm: (id) => assetsApiService.confirmAccount(id),
    listKey: queryKeys.assets.accountsByType,
    listPrefix: queryKeys.assets.accountsPrefix,
    dependents: accountDependents,
  },
};

type ReviewedRow = { id: string; lastReviewedAt: Date | string };

function makeHoldingHooks<K extends HoldingKind>(kind: K) {
  const api = HOLDING_API[kind] as HoldingApi<K>;
  type T = HoldingTypes[K];

  return {
    /** Every holding of one type. */
    useByType(type: T["type"], opts: { includeDisposed?: boolean } = {}) {
      return useQuery({
        queryKey: api.listKey(type, opts.includeDisposed),
        queryFn: () => api.list(type, opts),
      });
    },

    useCreate() {
      return useMutation({
        mutationFn: (data: T["create"]) => api.create(data),
        meta: { errorMessage: `Failed to create ${api.noun}`, invalidates: api.dependents },
      });
    },

    useUpdate() {
      return useMutation({
        mutationFn: ({ id, data }: { id: string; data: T["update"] }) => api.update(id, data),
        meta: { errorMessage: `Failed to update ${api.noun}`, invalidates: api.dependents },
      });
    },

    useDelete() {
      return useMutation({
        mutationFn: (id: string) => api.remove(id),
        meta: { errorMessage: `Failed to delete ${api.noun}`, invalidates: api.dependents },
      });
    },

    useRecordBalance() {
      return useMutation({
        mutationFn: ({ id, data }: { id: string; data: T["record"] }) => api.record(id, data),
        meta: { errorMessage: "Failed to record balance", invalidates: api.dependents },
      });
    },

    /**
     * Confirming only bumps `lastReviewedAt`: no balance changes, so only this
     * kind's lists (which show review state) are refreshed — not the summary,
     * forecast or cashflow. The bump is applied optimistically.
     */
    useConfirm() {
      const qc = useQueryClient();
      return useMutation({
        mutationFn: (id: string) => api.confirm(id),
        onMutate: async (id: string) => {
          await qc.cancelQueries({ queryKey: api.listPrefix });
          const now = new Date();
          const snapshots = qc.getQueriesData<ReviewedRow[]>({ queryKey: api.listPrefix });
          for (const [key, data] of snapshots) {
            if (!Array.isArray(data)) continue;
            qc.setQueryData<ReviewedRow[]>(
              key,
              data.map((r) => (r.id === id ? { ...r, lastReviewedAt: now } : r))
            );
          }
          return { snapshots };
        },
        onError: (_error: unknown, _id, ctx) => {
          for (const [key, data] of ctx?.snapshots ?? []) qc.setQueryData(key, data);
        },
        meta: { errorMessage: `Failed to confirm ${api.noun}`, invalidates: [api.listPrefix] },
      });
    },
  };
}

/** The hooks for each kind of holding: `holdingHooks[kind].useCreate()` and so on. */
export const holdingHooks = {
  asset: makeHoldingHooks("asset"),
  account: makeHoldingHooks("account"),
};

/**
 * Close an account: records £0, optionally moves the remaining balance into another
 * account, and marks it disposed. Moves money between accounts, so it refreshes the
 * same dependents as any account change.
 */
export function useCloseAccount() {
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: CloseAccountInput }) =>
      assetsApiService.closeAccount(id, data),
    meta: { errorMessage: "Failed to close account", invalidates: accountDependents },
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

/** One kind's hooks, or (with `HoldingKind`) hooks that take either kind's inputs. */
export type HoldingHooks<K extends HoldingKind> = ReturnType<typeof makeHoldingHooks<K>>;

/**
 * The hooks for a kind chosen at run time. Inputs are typed as either kind's;
 * the caller builds the input that matches `kind`. Both kinds call the same
 * React hooks in the same order, so the choice is safe across renders.
 */
export function holdingHooksFor(kind: HoldingKind): HoldingHooks<HoldingKind> {
  return holdingHooks[kind] as unknown as HoldingHooks<HoldingKind>;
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
