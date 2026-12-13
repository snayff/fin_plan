import { prisma } from "../config/database.js";
import type { ActorCtx } from "./audit.service.js";
import { NotFoundError, ValidationError } from "../utils/errors.js";
import { toMonthlyAmount, SETTINGS_DEFAULTS } from "@finplan/shared";
import { getIsaTaxYearWindow } from "../utils/isa-tax-year.js";
import { forecastContribution, type ForecastInput } from "../utils/isa-forecast.js";
import { assertMemberInHousehold as assertMemberInHouseholdShared } from "./ownership.js";
import { latestBalanceInclude, loadActiveItemAmounts } from "./holdings.js";
import {
  auditedCreate,
  auditedDelete,
  auditedUpdate,
  confirmReviewed,
  findOwned,
  type RowOf,
} from "./crud.js";
import type { PrismaClient } from "@prisma/client";
import type {
  AssetType,
  AccountType,
  CreateAssetInput,
  UpdateAssetInput,
  RecordAssetBalanceInput,
  CreateAccountInput,
  UpdateAccountInput,
  RecordAccountBalanceInput,
  UpdateBalanceEntryInput,
  CloseAccountInput,
} from "@finplan/shared";

// ── Helpers ──────────────────────────────────────────────────────────────────

function getLatestBalance<T extends { date: Date; createdAt: Date }>(balances: T[]): T | null {
  if (balances.length === 0) return null;
  return balances.reduce((best, curr) => {
    if (curr.date > best.date) return curr;
    if (curr.date < best.date) return best;
    return curr.createdAt > best.createdAt ? curr : best;
  });
}

/** An item's model, its balance model and the balance's link to it, for asset and account alike. */
const HOLDINGS = {
  asset: { model: "asset", balance: "assetBalance", parent: "assetId", label: "Asset" },
  account: { model: "account", balance: "accountBalance", parent: "accountId", label: "Account" },
} as const;
type Kind = keyof typeof HOLDINGS;
type BalanceRow<K extends Kind> = RowOf<(typeof HOLDINGS)[K]["balance"]>;

/** The slice of a balance model's delegate the shared holding steps use. */
interface BalanceTable<R> {
  findFirst(args: object): Promise<R | null>;
  findMany(args: object): Promise<R[]>;
  create(args: { data: object }): Promise<R>;
  update(args: { where: { id: string }; data: object }): Promise<R>;
}

function balances<K extends Kind>(db: PrismaClient, kind: K) {
  return db[HOLDINGS[kind].balance] as unknown as BalanceTable<BalanceRow<K>>;
}

const BALANCE_HISTORY_ORDER = [{ date: "desc" as const }, { createdAt: "desc" as const }];

/** Stamp the item reviewed: recording or editing a balance confirms it. */
function touch(tx: PrismaClient, kind: Kind, id: string) {
  const items = tx[HOLDINGS[kind].model] as unknown as {
    update(args: { where: { id: string }; data: object }): Promise<unknown>;
  };
  return items.update({ where: { id }, data: { lastReviewedAt: new Date() } });
}

/** The item's opening balance, recorded with it when the create input gives one. */
async function createInitialBalance(
  tx: PrismaClient,
  kind: Kind,
  id: string,
  value: number | undefined,
  date: string | undefined
) {
  if (value === undefined) return;
  const data = { [HOLDINGS[kind].parent]: id, value, date: date ? new Date(date) : new Date() };
  await balances(tx, kind).create({ data });
}

/**
 * The balance, confirm and delete steps assets and accounts share. A balance
 * entry is reachable only through an owned parent: masked as not found otherwise.
 */
function holdingSteps<K extends Kind>(kind: K) {
  const { model, parent, label } = HOLDINGS[kind];
  const name = kind.toUpperCase();
  const resource = `${kind}-balance`;
  const owned = (householdId: string, id: string) => findOwned(model, householdId, id, label);

  async function ownedBalance(householdId: string, id: string, balanceId: string) {
    const balance = await balances(prisma, kind).findFirst({
      where: { id: balanceId, [parent]: id, [model]: { householdId } },
      select: { id: true },
    });
    if (!balance) throw new NotFoundError("Balance not found");
  }

  return {
    owned,

    async remove(householdId: string, id: string, ctx: ActorCtx) {
      await owned(householdId, id);
      return auditedDelete(model, id, { ctx, action: `DELETE_${name}`, resource: kind });
    },

    async confirm(householdId: string, id: string, ctx: ActorCtx) {
      await owned(householdId, id);
      return confirmReviewed(model, id, { ctx, action: `CONFIRM_${name}`, resource: kind });
    },

    async recordBalance(
      householdId: string,
      id: string,
      data: RecordAssetBalanceInput | RecordAccountBalanceInput,
      ctx: ActorCtx
    ): Promise<BalanceRow<K>> {
      await owned(householdId, id);
      const target = { ctx, action: `RECORD_${name}_BALANCE`, resource };
      return auditedCreate({ ...target, resourceId: id }, async (tx) => {
        const balance = await balances(tx, kind).create({
          data: {
            [parent]: id,
            value: data.value,
            date: new Date(data.date),
            note: data.note ?? null,
          },
        });
        await touch(tx, kind, id);
        return balance;
      });
    },

    async listBalances(householdId: string, id: string) {
      await owned(householdId, id);
      return balances(prisma, kind).findMany({
        where: { [parent]: id },
        orderBy: BALANCE_HISTORY_ORDER,
      });
    },

    async updateBalance(
      householdId: string,
      id: string,
      balanceId: string,
      data: UpdateBalanceEntryInput,
      ctx: ActorCtx
    ): Promise<BalanceRow<K>> {
      await ownedBalance(householdId, id, balanceId);
      const target = { ctx, action: `UPDATE_${name}_BALANCE`, resource };
      return auditedUpdate(HOLDINGS[kind].balance, balanceId, target, async (tx) => {
        const balance = await balances(tx, kind).update({
          where: { id: balanceId },
          data: balanceEntryPatch(data),
        });
        await touch(tx, kind, id);
        return balance;
      });
    },

    async deleteBalance(householdId: string, id: string, balanceId: string, ctx: ActorCtx) {
      await ownedBalance(householdId, id, balanceId);
      const target = { ctx, action: `DELETE_${name}_BALANCE`, resource };
      // Kept as before: the audit row diffs the removed entry against itself.
      return auditedDelete(HOLDINGS[kind].balance, balanceId, target, { deletes: false });
    },
  };
}

const assetSteps = holdingSteps("asset");
const accountSteps = holdingSteps("account");
const assertAccountOwned = accountSteps.owned;

function balanceEntryPatch(data: UpdateBalanceEntryInput) {
  return {
    ...(data.value !== undefined ? { value: data.value } : {}),
    ...(data.date !== undefined ? { date: new Date(data.date) } : {}),
    ...(data.note !== undefined ? { note: data.note } : {}),
  };
}

async function assertMemberInHousehold(householdId: string, memberId: string) {
  await assertMemberInHouseholdShared(householdId, memberId, {
    query: "findUnique",
    error: "ValidationError",
    message: "Member not found in household",
  });
}

// ── Disposal helpers ─────────────────────────────────────────────────────────

interface DisposalPatch {
  disposedAt?: string | null;
  disposalAccountId?: string | null;
}

interface ResolvedDisposal {
  /** undefined = field not in patch (no change); Date | null otherwise */
  disposedAt?: Date | null;
  /** undefined = field not in patch (no change); string | null otherwise */
  disposalAccountId?: string | null;
}

/**
 * Validate a disposal patch and resolve the ISO date string into a Date.
 *
 * Rules:
 *   - If neither disposedAt nor disposalAccountId is in the patch → no-op.
 *   - disposedAt null/cleared → both fields cleared (reopen).
 *   - disposedAt set with no account → item is closed, no proceeds transferred.
 *   - When an account is set: it must exist in this household and ≠ source.
 */
async function resolveDisposalPatch(
  householdId: string,
  data: DisposalPatch,
  sourceAccountId: string | null
): Promise<ResolvedDisposal> {
  const { disposedAt, disposalAccountId } = data;
  if (disposedAt === undefined && disposalAccountId === undefined) return {};
  // Clearing the date (reopening) always clears the proceeds account too.
  if (disposedAt == null) {
    if (disposalAccountId != null) {
      throw new ValidationError("disposalAccountId requires disposedAt");
    }
    return { disposedAt: null, disposalAccountId: null };
  }
  // Closed with no proceeds account is valid: the item is just retired.
  if (disposalAccountId == null) {
    return { disposedAt: new Date(disposedAt), disposalAccountId: null };
  }
  if (sourceAccountId && disposalAccountId === sourceAccountId) {
    throw new ValidationError("An account cannot dispose into itself");
  }
  await assertAccountOwned(householdId, disposalAccountId);
  return { disposedAt: new Date(disposedAt), disposalAccountId };
}

/**
 * An item can only be closed (disposedAt on or before today) once its latest
 * balance is £0. Future-dated disposals are planned sales and stay allowed.
 * An item with no balances recorded has nothing to zero out.
 */
async function assertZeroBalanceToClose(
  kind: "asset" | "account",
  id: string,
  disposedAt: Date | null | undefined
) {
  if (disposedAt == null) return;
  const todayEnd = startOfDayUtc(new Date());
  todayEnd.setUTCDate(todayEnd.getUTCDate() + 1);
  if (disposedAt >= todayEnd) return;
  const orderBy = [{ date: "desc" as const }, { createdAt: "desc" as const }];
  const latest =
    kind === "asset"
      ? await prisma.assetBalance.findFirst({ where: { assetId: id }, orderBy })
      : await prisma.accountBalance.findFirst({ where: { accountId: id }, orderBy });
  if (latest && latest.value !== 0) {
    throw new ValidationError("Record a £0 balance before closing");
  }
}

const ASSET_TYPES: AssetType[] = ["Property", "Vehicle", "Other"];
const ACCOUNT_TYPES: AccountType[] = ["Current", "Savings", "Pension", "StocksAndShares", "Other"];

function assertLimitOnlyOnSavings(type: AccountType | undefined, limit: unknown) {
  if (limit !== undefined && limit !== null && type !== "Savings") {
    throw new ValidationError("monthlyContributionLimit is only valid on Savings accounts");
  }
}

// "Active" = no disposal date set, OR disposal date is in the future.
// Items with disposedAt <= today are historical and excluded from default lists.
function activeWhere() {
  const today = startOfDayUtc(new Date());
  return {
    OR: [{ disposedAt: null }, { disposedAt: { gt: today } }],
  };
}

function startOfDayUtc(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

// ── Service ──────────────────────────────────────────────────────────────────

export const assetsService = {
  async getSummary(householdId: string) {
    // Summaries reflect ACTIVE holdings only — disposed items are historical.
    const [assets, accounts] = await Promise.all([
      prisma.asset.findMany({
        where: { householdId, ...activeWhere() },
        include: latestBalanceInclude,
      }),
      prisma.account.findMany({
        where: { householdId, ...activeWhere() },
        include: latestBalanceInclude,
      }),
    ]);

    const assetTotals = Object.fromEntries(
      ASSET_TYPES.map((t) => [
        t,
        assets
          .filter((a) => a.type === t)
          .reduce((sum, a) => sum + (getLatestBalance(a.balances)?.value ?? 0), 0),
      ])
    ) as Record<AssetType, number>;

    const accountTotals = Object.fromEntries(
      ACCOUNT_TYPES.map((t) => [
        t,
        accounts
          .filter((a) => a.type === t)
          .reduce((sum, a) => sum + (getLatestBalance(a.balances)?.value ?? 0), 0),
      ])
    ) as Record<AccountType, number>;

    // Net worth excludes pensions everywhere (#164): pensions are illiquid,
    // retirement-restricted wealth surfaced separately in the Forecast. Excluding
    // them here keeps the Overview grand total reconciled with forecast year-0.
    const grandTotal =
      Object.values(assetTotals).reduce((s, v) => s + v, 0) +
      Object.entries(accountTotals).reduce((s, [type, v]) => (type === "Pension" ? s : s + v), 0);

    return { assetTotals, accountTotals, grandTotal };
  },

  // ── Assets ──────────────────────────────────────────────────────────────────

  async listAssetsByType(
    householdId: string,
    type: AssetType,
    opts: { includeDisposed?: boolean } = {}
  ) {
    const assets = await prisma.asset.findMany({
      where: { householdId, type, ...(opts.includeDisposed ? {} : activeWhere()) },
      include: latestBalanceInclude,
      orderBy: { createdAt: "asc" },
    });

    return assets.map((a) => {
      const latest = getLatestBalance(a.balances);
      return {
        ...a,
        currentBalance: latest?.value ?? 0,
        currentBalanceDate: latest?.date ?? null,
      };
    });
  },

  async createAsset(householdId: string, data: CreateAssetInput, ctx: ActorCtx) {
    if (data.memberId) {
      await assertMemberInHousehold(householdId, data.memberId);
    }
    const resolved = await resolveDisposalPatch(
      householdId,
      { disposedAt: data.disposedAt, disposalAccountId: data.disposalAccountId },
      null
    );
    const { initialValue, initialValueDate, disposedAt: _d, disposalAccountId: _a, ...rest } = data;
    return auditedCreate({ ctx, action: "CREATE_ASSET", resource: "asset" }, async (tx) => {
      const asset = await tx.asset.create({ data: { householdId, ...rest, ...resolved } });
      await createInitialBalance(tx, "asset", asset.id, initialValue, initialValueDate);
      return asset;
    });
  },

  async updateAsset(householdId: string, assetId: string, data: UpdateAssetInput, ctx: ActorCtx) {
    await assetSteps.owned(householdId, assetId);
    if (data.memberId) {
      await assertMemberInHousehold(householdId, data.memberId);
    }
    const resolved = await resolveDisposalPatch(
      householdId,
      { disposedAt: data.disposedAt, disposalAccountId: data.disposalAccountId },
      null
    );
    await assertZeroBalanceToClose("asset", assetId, resolved.disposedAt);
    const { disposedAt: _d, disposalAccountId: _a, ...rest } = data;
    const target = { ctx, action: "UPDATE_ASSET", resource: "asset" };
    return auditedUpdate("asset", assetId, target, { ...rest, ...resolved });
  },

  deleteAsset: assetSteps.remove,
  recordAssetBalance: assetSteps.recordBalance,
  listAssetBalances: assetSteps.listBalances,
  updateAssetBalance: assetSteps.updateBalance,
  deleteAssetBalance: assetSteps.deleteBalance,
  confirmAsset: assetSteps.confirm,

  // ── Accounts ─────────────────────────────────────────────────────────────────

  async listAccountsByType(
    householdId: string,
    type: AccountType,
    opts: { includeDisposed?: boolean } = {}
  ) {
    const accounts = await prisma.account.findMany({
      where: { householdId, type, ...(opts.includeDisposed ? {} : activeWhere()) },
      include: {
        ...latestBalanceInclude,
        linkedItems: { select: { id: true, name: true, spendType: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    const amountByItemId = await loadActiveItemAmounts(
      prisma,
      householdId,
      accounts.flatMap((a) => a.linkedItems.map((i) => i.id)),
      new Date()
    );

    let savingsDefaultRate: number | null = null;
    if (type === "Savings") {
      const settings = await prisma.householdSettings.findUnique({ where: { householdId } });
      savingsDefaultRate = settings?.savingsRatePct ?? null;
    }

    function effectiveRate(a: { growthRatePct: number | null }): number | null {
      return a.growthRatePct ?? savingsDefaultRate;
    }

    return accounts.map((a) => {
      const latest = getLatestBalance(a.balances);
      const linkedItems = a.linkedItems.map((item) => {
        const amount = amountByItemId.get(item.id) ?? 0;
        const lumpSumExceedsCap =
          a.monthlyContributionLimit != null && amount > a.monthlyContributionLimit;
        return { ...item, amount, lumpSumExceedsCap };
      });
      const monthlyContribution = linkedItems.reduce(
        (sum, item) => sum + toMonthlyAmount(item.amount, item.spendType),
        0
      );

      const limit = a.monthlyContributionLimit;
      const spareMonthly = limit != null ? limit - monthlyContribution : null;
      const isOverCap = limit != null && monthlyContribution > limit;
      let higherRateTarget: { id: string; name: string; growthRatePct: number } | null = null;
      let hasSpareCapacityNudge = false;

      if (type === "Savings" && limit != null && spareMonthly != null && spareMonthly >= 25) {
        const myRate = effectiveRate(a);
        if (myRate != null) {
          const candidates = accounts
            .filter((c) => c.id !== a.id)
            .filter((c) => c.memberId === a.memberId || c.memberId === null);
          const eligible = candidates
            .map((c) => ({ c, rate: effectiveRate(c) }))
            .filter((x): x is { c: (typeof accounts)[number]; rate: number } => x.rate != null)
            .filter((x) => x.rate > myRate)
            .filter((x) => {
              if (x.c.monthlyContributionLimit == null) return true;
              const cIds = x.c.linkedItems.map((i) => i.id);
              const cMonthly = cIds.reduce(
                (sum, id) =>
                  sum +
                  toMonthlyAmount(
                    amountByItemId.get(id) ?? 0,
                    x.c.linkedItems.find((i) => i.id === id)!.spendType
                  ),
                0
              );
              return x.c.monthlyContributionLimit - cMonthly > 0;
            })
            .sort((a, b) => b.rate - a.rate || a.c.name.localeCompare(b.c.name));
          const winner = eligible[0];
          if (winner) {
            higherRateTarget = { id: winner.c.id, name: winner.c.name, growthRatePct: winner.rate };
            hasSpareCapacityNudge = true;
          }
        }
      }

      return {
        ...a,
        currentBalance: latest?.value ?? 0,
        currentBalanceDate: latest?.date ?? null,
        linkedItems,
        monthlyContribution,
        spareMonthly,
        isOverCap,
        hasSpareCapacityNudge,
        higherRateTarget,
        effectiveGrowthRatePct: effectiveRate(a),
      };
    });
  },

  async createAccount(householdId: string, data: CreateAccountInput, ctx: ActorCtx) {
    if (data.memberId) {
      await assertMemberInHousehold(householdId, data.memberId);
    }
    assertLimitOnlyOnSavings(data.type, (data as Record<string, unknown>).monthlyContributionLimit);
    const resolved = await resolveDisposalPatch(
      householdId,
      { disposedAt: data.disposedAt, disposalAccountId: data.disposalAccountId },
      null
    );
    const { initialValue, initialValueDate, disposedAt: _d, disposalAccountId: _a, ...rest } = data;
    return auditedCreate({ ctx, action: "CREATE_ACCOUNT", resource: "account" }, async (tx) => {
      const account = await tx.account.create({ data: { householdId, ...rest, ...resolved } });
      await createInitialBalance(tx, "account", account.id, initialValue, initialValueDate);
      return account;
    });
  },

  async updateAccount(
    householdId: string,
    accountId: string,
    data: UpdateAccountInput,
    ctx: ActorCtx
  ) {
    await assertAccountOwned(householdId, accountId);
    if (data.memberId) {
      await assertMemberInHousehold(householdId, data.memberId);
    }
    const resolved = await resolveDisposalPatch(
      householdId,
      { disposedAt: data.disposedAt, disposalAccountId: data.disposalAccountId },
      accountId
    );
    await assertZeroBalanceToClose("account", accountId, resolved.disposedAt);
    const { disposedAt: _d, disposalAccountId: _a, ...rest } = data;
    const target = { ctx, action: "UPDATE_ACCOUNT", resource: "account" };
    return auditedUpdate("account", accountId, target, async (tx) => {
      const existing = await tx.account.findUnique({ where: { id: accountId } });
      const effectiveType = ((data as Record<string, unknown>).type ?? existing?.type) as
        AccountType | undefined;
      const incomingLimit = (data as Record<string, unknown>).monthlyContributionLimit;
      assertLimitOnlyOnSavings(effectiveType, incomingLimit);
      // An ISA account must always have an owning member — its allowance is
      // tracked per member. Reject clearing memberId while the account remains
      // (or becomes) an ISA. undefined = no change; null = explicit clear.
      const effectiveIsa = (data.isISA ?? existing?.isISA) === true;
      const memberCleared = data.memberId === null;
      const memberStillUnset = data.memberId === undefined && existing?.memberId == null;
      if (effectiveIsa && (memberCleared || memberStillUnset)) {
        throw new ValidationError("ISA accounts must have a member assigned");
      }
      const patch: Record<string, unknown> = { ...rest, ...resolved };
      if (effectiveType !== "Savings" && existing?.monthlyContributionLimit != null) {
        patch.monthlyContributionLimit = null;
      }
      return tx.account.update({ where: { id: accountId }, data: patch });
    });
  },

  deleteAccount: accountSteps.remove,
  recordAccountBalance: accountSteps.recordBalance,
  listAccountBalances: accountSteps.listBalances,
  updateAccountBalance: accountSteps.updateBalance,
  deleteAccountBalance: accountSteps.deleteBalance,
  confirmAccount: accountSteps.confirm,

  /**
   * Close an account: record £0 at `date`, optionally move the closing balance
   * into another account, and mark the account disposed. One audited transaction,
   * so history is kept and the totals never double-count the moved money.
   */
  async closeAccount(
    householdId: string,
    accountId: string,
    data: CloseAccountInput,
    ctx: ActorCtx
  ) {
    const source = await assertAccountOwned(householdId, accountId);
    if (data.date > new Date().toISOString().slice(0, 10)) {
      throw new ValidationError("Close date cannot be in the future");
    }
    const targetId = data.transferToAccountId ?? null;
    if (targetId) {
      if (targetId === accountId) {
        throw new ValidationError("An account cannot transfer into itself");
      }
      await assertAccountOwned(householdId, targetId);
    }
    const closeDate = new Date(data.date);
    const orderBy = [{ date: "desc" as const }, { createdAt: "desc" as const }];

    const target = { ctx, action: "CLOSE_ACCOUNT", resource: "account" };
    return auditedUpdate("account", accountId, target, async (tx) => {
      const latest = await tx.accountBalance.findFirst({ where: { accountId }, orderBy });
      if (latest && latest.date > closeDate) {
        throw new ValidationError("Close date cannot be before the latest recorded balance");
      }
      const amount = latest?.value ?? 0;

      if (targetId && amount > 0) {
        const targetLatest = await tx.accountBalance.findFirst({
          where: { accountId: targetId },
          orderBy,
        });
        if (targetLatest && targetLatest.date > closeDate) {
          throw new ValidationError(
            "Close date cannot be before the latest balance of the receiving account"
          );
        }
        await tx.accountBalance.create({
          data: {
            accountId: targetId,
            value: (targetLatest?.value ?? 0) + amount,
            date: closeDate,
            note: `Transfer from ${source.name}`,
          },
        });
        await tx.account.update({
          where: { id: targetId },
          data: { lastReviewedAt: new Date() },
        });
      }

      if (latest == null || amount !== 0) {
        await tx.accountBalance.create({
          data: {
            accountId,
            value: 0,
            date: closeDate,
            note: targetId && amount > 0 ? "Closed — transferred out" : "Closed",
          },
        });
      }
      return tx.account.update({
        where: { id: accountId },
        data: { disposedAt: closeDate, disposalAccountId: null, lastReviewedAt: new Date() },
      });
    });
  },

  async getIsaAllowanceSummary(householdId: string, today: Date = new Date()) {
    const settings = await prisma.householdSettings.findUnique({ where: { householdId } });
    const annualLimit = settings?.isaAnnualLimit ?? SETTINGS_DEFAULTS.isaAnnualLimit;
    const window = getIsaTaxYearWindow(today);

    const isaAccounts = await prisma.account.findMany({
      where: {
        householdId,
        isISA: true,
        type: "Savings",
        ...activeWhere(),
      },
      include: {
        member: { select: { id: true, name: true } },
        linkedItems: { select: { id: true, spendType: true, dueDate: true } },
      },
    });

    if (isaAccounts.length === 0) {
      return {
        taxYearStart: window.start.toISOString().slice(0, 10),
        taxYearEnd: window.end.toISOString().slice(0, 10),
        daysRemaining: window.daysRemaining,
        annualLimit,
        byMember: [],
        memberlessIsaCount: 0,
      };
    }

    // Resolve current amounts for all linked items via ItemAmountPeriod (matches existing pattern).
    const allLinkedItemIds = isaAccounts.flatMap((a) => a.linkedItems.map((i) => i.id));
    const periods =
      allLinkedItemIds.length > 0
        ? await prisma.itemAmountPeriod.findMany({
            where: {
              householdId,
              itemType: "discretionary_item",
              itemId: { in: allLinkedItemIds },
              startDate: { lte: today },
              OR: [{ endDate: null }, { endDate: { gt: today } }],
            },
          })
        : [];
    const amountByItemId = new Map<string, number>();
    for (const p of periods) amountByItemId.set(p.itemId, p.amount);

    // Group by member.
    type Bucket = {
      memberId: string;
      name: string;
      used: number;
      forecastInputs: ForecastInput[];
    };
    const buckets = new Map<string, Bucket>();
    // Data-quality signal: ISA accounts with no owning member are excluded from
    // the per-member allowance breakdown (their allowance can't be attributed).
    let memberlessIsaCount = 0;
    for (const a of isaAccounts) {
      if (!a.memberId || !a.member) {
        memberlessIsaCount += 1;
        continue;
      }
      const b = buckets.get(a.memberId) ?? {
        memberId: a.memberId,
        name: a.member.name,
        used: 0,
        forecastInputs: [],
      };
      b.used += a.isaYearContribution ?? 0;
      for (const item of a.linkedItems) {
        b.forecastInputs.push({
          amount: amountByItemId.get(item.id) ?? 0,
          spendType: item.spendType,
          dueDate: item.dueDate,
        });
      }
      buckets.set(a.memberId, b);
    }

    const byMember = Array.from(buckets.values())
      .map((b) => {
        const f = forecastContribution(b.forecastInputs, today, window.end);
        const monthlyPlanned =
          f.amount > 0 && window.daysRemaining > 0
            ? (f.amount * 30.4375) / Math.max(1, window.daysRemaining)
            : 0;
        return {
          memberId: b.memberId,
          name: b.name,
          used: b.used,
          forecast: f.amount,
          forecastedYearTotal: b.used + f.amount,
          monthlyPlanned,
          estimatedFlag: f.estimated,
        };
      })
      .sort((x, y) => x.name.localeCompare(y.name));

    return {
      taxYearStart: window.start.toISOString().slice(0, 10),
      taxYearEnd: window.end.toISOString().slice(0, 10),
      daysRemaining: window.daysRemaining,
      annualLimit,
      byMember,
      memberlessIsaCount,
    };
  },
};
