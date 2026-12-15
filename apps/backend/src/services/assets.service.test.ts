import { describe, it, expect, beforeEach, mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma.js";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));
mock.module("./audit.service.js", () => ({
  audited: mock(({ mutation }: { mutation: (tx: typeof prismaMock) => unknown }) =>
    mutation(prismaMock)
  ),
  actorFields: (ctx: object) => ctx,
  computeDiff: () => [],
}));

const { assetsService } = await import("./assets.service.js");
const { latestBalanceInclude } = await import("./holdings.js");

// Happy-path writes, balance entries and ISA allowance run against the real
// database in assets.service.db.test.ts; this file covers derivations and the
// validation branches.

const HOUSEHOLD_ID = "hh-1";
const ASSET_ID = "asset-1";
const ACCOUNT_ID = "account-1";

const ctx = {
  householdId: HOUSEHOLD_ID,
  actorId: "user-1",
  actorName: "Jane Smith",
  ipAddress: "127.0.0.1",
  userAgent: "test",
};

const balance = (value: number, date: string, createdAt = date) => ({
  value,
  date: new Date(date),
  createdAt: new Date(createdAt),
});

/** A Savings account row as listAccountsByType reads it. */
const savings = (id: string, extra: object = {}) => ({
  id,
  name: id,
  type: "Savings",
  memberId: null,
  growthRatePct: null,
  monthlyContributionLimit: null,
  balances: [],
  linkedItems: [],
  ...extra,
});

/** Rows findUnique returns by id; each test starts from these defaults. */
let accounts: Record<string, object>;

beforeEach(() => {
  resetPrismaMocks();
  accounts = {
    [ACCOUNT_ID]: { id: ACCOUNT_ID, householdId: HOUSEHOLD_ID, name: "Zopa", type: "Current" },
    "target-acc": { id: "target-acc", householdId: HOUSEHOLD_ID },
    "foreign-acc": { id: "foreign-acc", householdId: "other-hh" },
  };
  prismaMock.account.findUnique.mockImplementation(
    (async (args: any) => accounts[args.where.id] ?? null) as any
  );
  prismaMock.asset.findUnique.mockImplementation((async (args: any) => ({
    id: args.where.id,
    householdId: args.where.id === ASSET_ID ? HOUSEHOLD_ID : "other-hh",
  })) as any);
  prismaMock.member.findUnique.mockImplementation((async (args: any) => ({
    id: args.where.id,
    householdId: args.where.id === "member-1" ? HOUSEHOLD_ID : "other-hh",
  })) as any);
});

// ── Reads ────────────────────────────────────────────────────────────────────

describe("assetsService.getSummary", () => {
  it("totals each type, zero-filling the rest, and leaves pensions out of grandTotal (#164)", async () => {
    prismaMock.asset.findMany.mockResolvedValue([
      { type: "Property", balances: [balance(200000, "2026-01-01")] },
      { type: "Vehicle", balances: [balance(9000, "2026-01-01")] },
    ] as any);
    prismaMock.account.findMany.mockResolvedValue([
      { type: "Savings", balances: [balance(10000, "2026-01-01")] },
      { type: "StocksAndShares", balances: [balance(5000, "2026-01-01")] },
      { type: "Pension", balances: [balance(50000, "2026-01-01")] },
    ] as any);

    const result = await assetsService.getSummary(HOUSEHOLD_ID);

    expect(result.assetTotals).toEqual({ Property: 200000, Vehicle: 9000, Other: 0 });
    expect(result.accountTotals).toMatchObject({ Savings: 10000, Current: 0, Pension: 50000 });
    // 200000 + 9000 + 10000 + 5000; the 50000 pension is reported but not summed.
    expect(result.grandTotal).toBe(224000);
  });

  it("every read fetches only the latest balance per holding", async () => {
    prismaMock.asset.findMany.mockResolvedValue([]);
    prismaMock.account.findMany.mockResolvedValue([]);

    await assetsService.getSummary(HOUSEHOLD_ID);
    await assetsService.listAssetsByType(HOUSEHOLD_ID, "Property");
    await assetsService.listAccountsByType(HOUSEHOLD_ID, "Pension");

    const calls = [
      ...prismaMock.asset.findMany.mock.calls,
      ...prismaMock.account.findMany.mock.calls,
    ] as unknown as [{ include: { balances: unknown } }][];
    expect(calls).toHaveLength(4);
    for (const [args] of calls) {
      expect(args.include.balances).toEqual(latestBalanceInclude.balances);
    }
  });
});

describe("assetsService.listAssetsByType", () => {
  it("takes the newest-dated balance, the later entry winning a same-day tie", async () => {
    prismaMock.asset.findMany.mockResolvedValue([
      {
        id: ASSET_ID,
        balances: [
          balance(185000, "2026-03-01", "2026-03-01T09:00:00Z"),
          balance(186000, "2026-03-01", "2026-03-01T10:00:00Z"),
          balance(180000, "2026-01-01"),
        ],
      },
    ] as any);

    const [asset] = await assetsService.listAssetsByType(HOUSEHOLD_ID, "Property");

    expect(asset!.currentBalance).toBe(186000);
    expect(asset!.currentBalanceDate).toEqual(new Date("2026-03-01"));
  });

  it("filters out disposed items unless includeDisposed is set", async () => {
    prismaMock.asset.findMany.mockResolvedValue([]);

    await assetsService.listAssetsByType(HOUSEHOLD_ID, "Property");
    await assetsService.listAssetsByType(HOUSEHOLD_ID, "Property", { includeDisposed: true });

    const [active, all] = prismaMock.asset.findMany.mock.calls.map(([args]) => args!.where);
    expect(active).toMatchObject({ OR: expect.any(Array) });
    expect(all).not.toHaveProperty("OR");
  });
});

describe("assetsService.listAccountsByType", () => {
  it("defaults balance and contribution to 0 and skips the period query with no linked items", async () => {
    prismaMock.account.findMany.mockResolvedValue([
      savings(ACCOUNT_ID, { type: "Current" }),
    ] as any);

    const [acc] = await assetsService.listAccountsByType(HOUSEHOLD_ID, "Current");

    expect(acc).toMatchObject({ currentBalance: 0, monthlyContribution: 0, linkedItems: [] });
    expect(prismaMock.itemAmountPeriod.findMany).not.toHaveBeenCalled();
  });

  it("derives monthlyContribution from the linked items' active amounts", async () => {
    prismaMock.account.findMany.mockResolvedValue([
      savings(ACCOUNT_ID, {
        linkedItems: [
          { id: "item-1", name: "ISA monthly", spendType: "monthly" },
          { id: "item-2", name: "ISA yearly top-up", spendType: "yearly" },
        ],
      }),
    ] as any);
    prismaMock.itemAmountPeriod.findMany.mockResolvedValue([
      { itemId: "item-1", amount: 300 },
      { itemId: "item-2", amount: 1200 },
    ] as any);

    const [acc] = await assetsService.listAccountsByType(HOUSEHOLD_ID, "Savings");

    // 300 monthly + 1200/12 yearly
    expect(acc!.monthlyContribution).toBe(400);
    expect(acc!.linkedItems.map((i) => i.amount)).toEqual([300, 1200]);
  });

  it("derives spare capacity and nudges towards the best eligible higher-rate account", async () => {
    prismaMock.account.findMany.mockResolvedValue([
      savings("a-low", {
        memberId: "m-1",
        growthRatePct: 3.5,
        monthlyContributionLimit: 200,
        linkedItems: [{ id: "li-1", name: "Saver", spendType: "monthly" }],
      }),
      savings("a-high", { memberId: "m-1", growthRatePct: 4.6 }),
      // Higher rate still, but another member's account...
      savings("a-other", { memberId: "m-2", growthRatePct: 6.0 }),
      // ...or already at its own cap: neither is eligible.
      savings("a-full", {
        growthRatePct: 5.0,
        monthlyContributionLimit: 100,
        linkedItems: [{ id: "li-2", name: "Full", spendType: "monthly" }],
      }),
    ] as any);
    prismaMock.itemAmountPeriod.findMany.mockResolvedValue([
      { itemId: "li-1", amount: 125 },
      { itemId: "li-2", amount: 100 },
    ] as any);

    const accounts = await assetsService.listAccountsByType(HOUSEHOLD_ID, "Savings");
    const byId = (id: string) => accounts.find((a) => a.id === id)!;

    expect(byId("a-low")).toMatchObject({
      monthlyContribution: 125,
      spareMonthly: 75,
      isOverCap: false,
      hasSpareCapacityNudge: true,
      higherRateTarget: { id: "a-high", growthRatePct: 4.6 },
    });
    expect(byId("a-high")).toMatchObject({
      spareMonthly: null,
      hasSpareCapacityNudge: false,
      higherRateTarget: null,
    });
  });

  it.each([
    ["flags a lump sum over the cap without being over cap monthly", "yearly", 1200, false],
    [
      "is over cap, with no nudge, when monthly contributions exceed the limit",
      "monthly",
      250,
      true,
    ],
  ] as const)("%s", async (_name, spendType, amount, overCap) => {
    prismaMock.account.findMany.mockResolvedValue([
      savings("a-1", {
        growthRatePct: 3.5,
        monthlyContributionLimit: 200,
        linkedItems: [{ id: "li-1", name: "Saver", spendType }],
      }),
    ] as any);
    prismaMock.itemAmountPeriod.findMany.mockResolvedValue([{ itemId: "li-1", amount }] as any);

    const [acc] = await assetsService.listAccountsByType(HOUSEHOLD_ID, "Savings");

    expect(acc!.linkedItems[0]!.lumpSumExceedsCap).toBe(true);
    expect(acc!.isOverCap).toBe(overCap);
    expect(acc!.hasSpareCapacityNudge).toBe(false);
  });

  it("excludes candidates whose effective rate cannot be resolved", async () => {
    prismaMock.account.findMany.mockResolvedValue([
      savings("a-low", { growthRatePct: 3.5, monthlyContributionLimit: 200 }),
      savings("a-norate"),
    ] as any);
    prismaMock.householdSettings.findUnique.mockResolvedValue(null);

    const [low] = await assetsService.listAccountsByType(HOUSEHOLD_ID, "Savings");

    expect(low).toMatchObject({ higherRateTarget: null, hasSpareCapacityNudge: false });
  });
});

// ── Writes ───────────────────────────────────────────────────────────────────

describe("asset and account writes", () => {
  it.each([
    {
      name: "createAsset closes an asset with no proceeds account",
      call: () =>
        assetsService.createAsset(
          HOUSEHOLD_ID,
          { name: "House", type: "Property", disposedAt: "2028-01-01" },
          ctx
        ),
      write: () => prismaMock.asset.create,
      data: { disposedAt: new Date("2028-01-01"), disposalAccountId: null },
    },
    {
      name: "createAsset stores a member and a disposal pair",
      call: () =>
        assetsService.createAsset(
          HOUSEHOLD_ID,
          {
            name: "House",
            type: "Property",
            memberId: "member-1",
            disposedAt: "2028-01-01",
            disposalAccountId: "target-acc",
          },
          ctx
        ),
      write: () => prismaMock.asset.create,
      data: {
        memberId: "member-1",
        disposedAt: new Date("2028-01-01"),
        disposalAccountId: "target-acc",
      },
    },
    {
      name: "createAccount allows a limit on a Savings account",
      call: () =>
        assetsService.createAccount(
          HOUSEHOLD_ID,
          { name: "Marcus", type: "Savings", monthlyContributionLimit: 200 } as any,
          ctx
        ),
      write: () => prismaMock.account.create,
      data: { monthlyContributionLimit: 200 },
    },
    {
      name: "updateAsset closes once the latest balance is £0",
      setup: () => prismaMock.assetBalance.findFirst.mockResolvedValue({ value: 0 } as any),
      call: () =>
        assetsService.updateAsset(
          HOUSEHOLD_ID,
          ASSET_ID,
          { disposedAt: "2020-01-01", disposalAccountId: null },
          ctx
        ),
      write: () => prismaMock.asset.update,
      data: { disposedAt: new Date("2020-01-01"), disposalAccountId: null },
    },
    {
      name: "updateAsset allows a future planned disposal with a non-zero balance",
      setup: () => prismaMock.assetBalance.findFirst.mockResolvedValue({ value: 5000 } as any),
      call: () =>
        assetsService.updateAsset(HOUSEHOLD_ID, ASSET_ID, { disposedAt: "2999-01-01" }, ctx),
      write: () => prismaMock.asset.update,
      data: { disposedAt: new Date("2999-01-01"), disposalAccountId: null },
    },
    {
      name: "updateAsset reopening clears the proceeds account too",
      call: () => assetsService.updateAsset(HOUSEHOLD_ID, ASSET_ID, { disposedAt: null }, ctx),
      write: () => prismaMock.asset.update,
      data: { disposedAt: null, disposalAccountId: null },
    },
    {
      name: "updateAccount nulls the limit when the type changes away from Savings",
      setup: () => {
        accounts[ACCOUNT_ID] = {
          id: ACCOUNT_ID,
          householdId: HOUSEHOLD_ID,
          type: "Savings",
          monthlyContributionLimit: 200,
        };
      },
      call: () =>
        assetsService.updateAccount(HOUSEHOLD_ID, ACCOUNT_ID, { type: "Other" } as any, ctx),
      write: () => prismaMock.account.update,
      data: { type: "Other", monthlyContributionLimit: null },
    },
  ])("$name", async ({ setup, call, write, data }) => {
    setup?.();
    write().mockResolvedValue({ id: "row-1" } as any);

    await call();

    expect(write()).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining(data) })
    );
  });

  it.each([
    {
      name: "createAsset with another household's member",
      call: () =>
        assetsService.createAsset(
          HOUSEHOLD_ID,
          { name: "H", type: "Property", memberId: "m-x" },
          ctx
        ),
      error: "Member not found in household",
    },
    {
      name: "updateAsset with another household's member",
      call: () => assetsService.updateAsset(HOUSEHOLD_ID, ASSET_ID, { memberId: "m-x" }, ctx),
      error: "Member not found in household",
    },
    {
      name: "updateAccount with another household's member",
      call: () => assetsService.updateAccount(HOUSEHOLD_ID, ACCOUNT_ID, { memberId: "m-x" }, ctx),
      error: "Member not found in household",
    },
    {
      name: "updateAsset on another household's asset",
      call: () => assetsService.updateAsset(HOUSEHOLD_ID, "foreign", { name: "x" }, ctx),
      error: "Asset not found",
    },
    {
      name: "updateAccount on a missing account",
      call: () => assetsService.updateAccount(HOUSEHOLD_ID, "missing", { name: "x" }, ctx),
      error: "Account not found",
    },
    {
      name: "createAsset naming a proceeds account without a date",
      call: () =>
        assetsService.createAsset(
          HOUSEHOLD_ID,
          { name: "H", type: "Property", disposalAccountId: "target-acc" },
          ctx
        ),
      error: "disposalAccountId requires disposedAt",
    },
    {
      name: "createAccount naming a proceeds account without a date",
      call: () =>
        assetsService.createAccount(
          HOUSEHOLD_ID,
          { name: "ISA", type: "Savings", disposalAccountId: "target-acc" },
          ctx
        ),
      error: "disposalAccountId requires disposedAt",
    },
    {
      name: "createAsset disposing into a missing account",
      call: () =>
        assetsService.createAsset(
          HOUSEHOLD_ID,
          { name: "H", type: "Property", disposedAt: "2028-01-01", disposalAccountId: "missing" },
          ctx
        ),
      error: "Account not found",
    },
    {
      name: "createAccount disposing into another household's account",
      call: () =>
        assetsService.createAccount(
          HOUSEHOLD_ID,
          {
            name: "SIPP",
            type: "Pension",
            disposedAt: "2030-06-01",
            disposalAccountId: "foreign-acc",
          },
          ctx
        ),
      error: "Account not found",
    },
    {
      name: "updateAccount disposing into itself",
      call: () =>
        assetsService.updateAccount(
          HOUSEHOLD_ID,
          ACCOUNT_ID,
          { disposedAt: "2030-06-01", disposalAccountId: ACCOUNT_ID },
          ctx
        ),
      error: "An account cannot dispose into itself",
    },
    {
      name: "updateAsset closing in the past with a non-zero balance",
      setup: () => prismaMock.assetBalance.findFirst.mockResolvedValue({ value: 5000 } as any),
      call: () =>
        assetsService.updateAsset(
          HOUSEHOLD_ID,
          ASSET_ID,
          { disposedAt: "2020-01-01", disposalAccountId: null },
          ctx
        ),
      error: "Record a £0 balance before closing",
    },
    {
      name: "updateAccount closing in the past with a non-zero balance",
      setup: () => prismaMock.accountBalance.findFirst.mockResolvedValue({ value: 10 } as any),
      call: () =>
        assetsService.updateAccount(HOUSEHOLD_ID, ACCOUNT_ID, { disposedAt: "2020-01-01" }, ctx),
      error: "Record a £0 balance before closing",
    },
    {
      name: "createAccount with a limit on a non-Savings account",
      call: () =>
        assetsService.createAccount(
          HOUSEHOLD_ID,
          { name: "Halifax", type: "Current", monthlyContributionLimit: 200 } as any,
          ctx
        ),
      error: "only valid on Savings accounts",
    },
    {
      name: "updateAccount setting a limit on a non-Savings account",
      call: () =>
        assetsService.updateAccount(
          HOUSEHOLD_ID,
          ACCOUNT_ID,
          { monthlyContributionLimit: 200 } as any,
          ctx
        ),
      error: "only valid on Savings accounts",
    },
    {
      name: "updateAccount clearing the member of an ISA (#143)",
      setup: () => {
        accounts[ACCOUNT_ID] = {
          id: ACCOUNT_ID,
          householdId: HOUSEHOLD_ID,
          type: "Savings",
          isISA: true,
          memberId: "member-1",
        };
      },
      call: () => assetsService.updateAccount(HOUSEHOLD_ID, ACCOUNT_ID, { memberId: null }, ctx),
      error: "ISA accounts must have a member assigned",
    },
  ])("rejects $name, writing nothing", async ({ setup, call, error }) => {
    setup?.();

    await expect(call()).rejects.toThrow(error);

    for (const write of [
      prismaMock.asset.create,
      prismaMock.asset.update,
      prismaMock.account.create,
      prismaMock.account.update,
    ]) {
      expect(write).not.toHaveBeenCalled();
    }
  });
});

describe("assetsService.closeAccount", () => {
  const DATE = "2026-12-01";
  const close = (data: object, id = ACCOUNT_ID) =>
    assetsService.closeAccount(HOUSEHOLD_ID, id, { date: DATE, ...data }, ctx);
  /** Latest balance per account id. */
  const latest = (byId: Record<string, { value: number; date: string }>) =>
    prismaMock.accountBalance.findFirst.mockImplementation((async (args: any) => {
      const row = byId[args.where.accountId];
      return row ? { value: row.value, date: new Date(row.date) } : null;
    }) as any);

  it("transfers the balance to the chosen account, zeroes the source and closes it", async () => {
    latest({
      [ACCOUNT_ID]: { value: 1500, date: "2026-11-21" },
      "target-acc": { value: 200, date: "2026-11-01" },
    });

    await close({ transferToAccountId: "target-acc" });

    expect(prismaMock.accountBalance.create.mock.calls.map(([args]) => args.data)).toEqual([
      { accountId: "target-acc", value: 1700, date: new Date(DATE), note: "Transfer from Zopa" },
      { accountId: ACCOUNT_ID, value: 0, date: new Date(DATE), note: "Closed — transferred out" },
    ]);
    expect(prismaMock.account.update).toHaveBeenCalledWith({
      where: { id: ACCOUNT_ID },
      data: expect.objectContaining({ disposedAt: new Date(DATE), disposalAccountId: null }),
    });
  });

  it.each([
    ["records a £0 'Closed' entry without a transfer", 1500, 1],
    ["adds no duplicate £0 entry when already at £0", 0, 0],
  ])("%s", async (_name, value, entries) => {
    latest({ [ACCOUNT_ID]: { value, date: "2026-11-21" } });

    await close({});

    expect(prismaMock.accountBalance.create).toHaveBeenCalledTimes(entries);
    if (entries) {
      expect(prismaMock.accountBalance.create).toHaveBeenCalledWith({
        data: { accountId: ACCOUNT_ID, value: 0, date: new Date(DATE), note: "Closed" },
      });
    }
    expect(prismaMock.account.update).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "transferring into itself",
      { transferToAccountId: ACCOUNT_ID },
      ACCOUNT_ID,
      {},
      "An account cannot transfer into itself",
    ],
    [
      "a future close date",
      { date: "2999-01-01" },
      ACCOUNT_ID,
      {},
      "Close date cannot be in the future",
    ],
    ["an account in another household", {}, "foreign-acc", {}, "Account not found"],
    [
      "a date before the latest recorded balance",
      {},
      ACCOUNT_ID,
      { [ACCOUNT_ID]: { value: 10, date: "2026-12-10" } },
      "Close date cannot be before the latest recorded balance",
    ],
    [
      "a date before the receiving account's latest balance",
      { transferToAccountId: "target-acc" },
      ACCOUNT_ID,
      {
        [ACCOUNT_ID]: { value: 10, date: "2026-11-01" },
        "target-acc": { value: 5, date: "2026-12-10" },
      },
      "Close date cannot be before the latest balance of the receiving account",
    ],
  ] as const)("rejects %s", async (_name, data, id, balances, error) => {
    latest(balances);

    await expect(close(data, id)).rejects.toThrow(error);

    expect(prismaMock.accountBalance.create).not.toHaveBeenCalled();
    expect(prismaMock.account.update).not.toHaveBeenCalled();
  });
});
