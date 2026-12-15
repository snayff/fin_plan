import { useQueries, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { QueryKey } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { accountTypeSchema } from "@finplan/shared";
import type {
  AssetType,
  AccountType,
  AssetItem,
  AccountItem,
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
    queryFn: () => api("GET /api/assets/summary"),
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

/** `?disposed=true` only when asked for; otherwise no query at all. */
const disposedQuery = (opts: { includeDisposed?: boolean } = {}) =>
  opts.includeDisposed ? { query: { disposed: "true" } } : {};

const HOLDING_API: { [K in HoldingKind]: HoldingApi<K> } = {
  asset: {
    noun: "asset",
    list: (type, opts) =>
      api("GET /api/assets/assets/:type", { params: { type }, ...disposedQuery(opts) }),
    create: (body) => api("POST /api/assets/assets", { body }),
    update: (id, body) => api("PATCH /api/assets/assets/:id", { params: { id }, body }),
    remove: (id) => api("DELETE /api/assets/assets/:id", { params: { id } }),
    record: (id, body) => api("POST /api/assets/assets/:id/balance", { params: { id }, body }),
    confirm: (id) => api("POST /api/assets/assets/:id/confirm", { params: { id }, body: {} }),
    listKey: queryKeys.assets.assetsByType,
    listPrefix: queryKeys.assets.assetsPrefix,
    dependents: assetDependents,
  },
  account: {
    noun: "account",
    list: (type, opts) =>
      api("GET /api/assets/accounts/:type", { params: { type }, ...disposedQuery(opts) }),
    create: (body) => api("POST /api/assets/accounts", { body }),
    update: (id, body) => api("PATCH /api/assets/accounts/:id", { params: { id }, body }),
    remove: (id) => api("DELETE /api/assets/accounts/:id", { params: { id } }),
    record: (id, body) => api("POST /api/assets/accounts/:id/balance", { params: { id }, body }),
    confirm: (id) => api("POST /api/assets/accounts/:id/confirm", { params: { id }, body: {} }),
    listKey: queryKeys.assets.accountsByType,
    listPrefix: queryKeys.assets.accountsPrefix,
    dependents: accountDependents,
  },
};

type ReviewedRow = { id: string; lastReviewedAt: Date | string };

function makeHoldingHooks<K extends HoldingKind>(kind: K) {
  const holding = HOLDING_API[kind] as HoldingApi<K>;
  type T = HoldingTypes[K];

  return {
    /** Every holding of one type. */
    useByType(type: T["type"], opts: { includeDisposed?: boolean } = {}) {
      return useQuery({
        queryKey: holding.listKey(type, opts.includeDisposed),
        queryFn: () => holding.list(type, opts),
      });
    },

    useCreate() {
      return useMutation({
        mutationFn: (data: T["create"]) => holding.create(data),
        meta: { errorMessage: `Failed to create ${holding.noun}`, invalidates: holding.dependents },
      });
    },

    useUpdate() {
      return useMutation({
        mutationFn: ({ id, data }: { id: string; data: T["update"] }) => holding.update(id, data),
        meta: { errorMessage: `Failed to update ${holding.noun}`, invalidates: holding.dependents },
      });
    },

    useDelete() {
      return useMutation({
        mutationFn: (id: string) => holding.remove(id),
        meta: { errorMessage: `Failed to delete ${holding.noun}`, invalidates: holding.dependents },
      });
    },

    useRecordBalance() {
      return useMutation({
        mutationFn: ({ id, data }: { id: string; data: T["record"] }) => holding.record(id, data),
        meta: { errorMessage: "Failed to record balance", invalidates: holding.dependents },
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
        mutationFn: (id: string) => holding.confirm(id),
        onMutate: async (id: string) => {
          await qc.cancelQueries({ queryKey: holding.listPrefix });
          const now = new Date();
          const snapshots = qc.getQueriesData<ReviewedRow[]>({ queryKey: holding.listPrefix });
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
        meta: {
          errorMessage: `Failed to confirm ${holding.noun}`,
          invalidates: [holding.listPrefix],
        },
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
      api("POST /api/assets/accounts/:id/close", { params: { id }, body: data }),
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
      queryFn: () => HOLDING_API.account.list(type, {}),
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
function balanceDependents(kind: HoldingKind) {
  return kind === "asset" ? assetDependents : accountDependents;
}

/** The route family a holding's balances live under. */
const balanceFamily = (kind: HoldingKind) => (kind === "asset" ? "assets" : "accounts");

const recordBalance = (kind: HoldingKind, id: string, body: RecordAssetBalanceInput) =>
  api(`POST /api/assets/${balanceFamily(kind)}/:id/balance`, { params: { id }, body });

export function useBalanceHistory(kind: HoldingKind, ownerId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.assets.balanceHistory(kind, ownerId),
    queryFn: () =>
      api(`GET /api/assets/${balanceFamily(kind)}/:id/balances`, { params: { id: ownerId } }),
    enabled,
  });
}

export function useAddBalanceEntry(kind: HoldingKind, ownerId: string) {
  return useMutation({
    mutationFn: (body: { value: number; date: string; note?: string | null }) =>
      recordBalance(kind, ownerId, body),
    meta: { errorMessage: "Failed to add valuation", invalidates: balanceDependents(kind) },
  });
}

export function useDeleteBalanceEntry(kind: HoldingKind, ownerId: string) {
  return useMutation({
    mutationFn: (balanceId: string) =>
      api(`DELETE /api/assets/${balanceFamily(kind)}/:id/balances/:balanceId`, {
        params: { id: ownerId, balanceId },
      }),
    meta: { errorMessage: "Failed to remove valuation", invalidates: balanceDependents(kind) },
  });
}

/**
 * Applies an edited "current value" from an Edit form: corrects the latest valuation
 * in place (mirroring how a waterfall Amount edit rewrites the current period), or
 * records a first valuation dated today when the item has none.
 */
export function useSetCurrentValue(kind: HoldingKind) {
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
        ? api(`PATCH /api/assets/${balanceFamily(kind)}/:id/balances/:balanceId`, {
            params: { id: ownerId, balanceId: latestBalanceId },
            body: { value },
          })
        : recordBalance(kind, ownerId, { value, date: todayISO() }),
    meta: { errorMessage: "Failed to update value", invalidates: balanceDependents(kind) },
  });
}
