import { describe, it, expect, beforeEach, afterEach, setSystemTime, mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";
import { NotFoundError, ValidationError } from "../utils/errors";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));

const { cashflowService } = await import("./cashflow.service.js");

const fakeCtx = { householdId: "hh-1", actorId: "u-1", actorName: "Test User" } as const;

// ── Fixture factories ─────────────────────────────────────────────────────────

const day = (d: string | Date) => (d instanceof Date ? d : new Date(d));

function linked(id: string, value: number, date: string | Date, extra: object = {}) {
  const at = day(date);
  return {
    id,
    type: "Current",
    isCashflowLinked: true,
    disposedAt: null,
    disposalAccountId: null,
    linkedItems: [],
    balances: [{ value, date: at, createdAt: at }],
    ...extra,
  };
}

const income = (id: string, frequency: string, dueDate: string | Date, name = id) => ({
  id,
  name,
  frequency,
  dueDate: day(dueDate),
  householdId: "hh-1",
});

const committed = (id: string, spendType: string, dueDate: string | Date, name = id) => ({
  id,
  name,
  spendType,
  dueDate: day(dueDate),
  householdId: "hh-1",
});

const discretionary = (
  id: string,
  spendType: string,
  dueDate: string | Date | null,
  name = id
) => ({
  id,
  name,
  spendType,
  dueDate: dueDate === null ? null : day(dueDate),
  householdId: "hh-1",
});

type ItemType = "income_source" | "committed_item" | "discretionary_item";

function period(
  itemType: ItemType,
  itemId: string,
  amount: number,
  startDate: string = "2020-01-01",
  opts: { endDate?: string; dueDate?: string } = {}
) {
  return {
    itemType,
    itemId,
    startDate: new Date(startDate),
    endDate: opts.endDate ? new Date(opts.endDate) : null,
    amount,
    dueDate: opts.dueDate ? new Date(opts.dueDate) : null,
  };
}

interface Plan {
  accounts?: readonly object[];
  incomes?: readonly object[];
  committed?: readonly object[];
  discretionary?: readonly object[];
  periods?: readonly object[];
  assets?: readonly object[];
  settings?: object | null;
}

/** Sets every input the projection loads; anything omitted is empty. */
function plan(p: Plan) {
  if (p.accounts) prismaMock.account.findMany.mockResolvedValue(p.accounts as any);
  if (p.incomes) prismaMock.incomeSource.findMany.mockResolvedValue(p.incomes as any);
  if (p.committed) prismaMock.committedItem.findMany.mockResolvedValue(p.committed as any);
  if (p.discretionary)
    prismaMock.discretionaryItem.findMany.mockResolvedValue(p.discretionary as any);
  if (p.periods) prismaMock.itemAmountPeriod.findMany.mockResolvedValue(p.periods as any);
  if (p.assets) prismaMock.asset.findMany.mockResolvedValue(p.assets as any);
  if (p.settings !== undefined)
    prismaMock.householdSettings.findUnique.mockResolvedValue(p.settings as any);
}

const project = (startYear: number, startMonth: number, monthCount: number) =>
  cashflowService.getProjection("hh-1", { startYear, startMonth, monthCount });

/** Months (as "YYYY-M") that carry a non-zero net change, with that change. */
const eventMonths = (r: {
  months: Array<{ year: number; month: number; netChange: number }>;
}): ReadonlyArray<readonly [string, number]> =>
  r.months.filter((m) => m.netChange !== 0).map((m) => [`${m.year}-${m.month}`, m.netChange]);

const totalNet = (r: { months: Array<{ netChange: number }> }) =>
  r.months.reduce((s, m) => s + m.netChange, 0);

function daysFromToday(n: number): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + n);
  return d;
}

beforeEach(() => {
  resetPrismaMocks();
  plan({
    accounts: [],
    incomes: [],
    committed: [],
    discretionary: [],
    periods: [],
    assets: [],
    settings: null,
  });
});

afterEach(() => setSystemTime());

// ── Account linking ───────────────────────────────────────────────────────────

describe("cashflowService.listLinkableAccounts", () => {
  it("returns Current and Savings accounts with their isCashflowLinked + latest balance", async () => {
    plan({
      accounts: [
        { ...linked("a1", 4200, "2026-04-01"), name: "Joint Current" },
        {
          ...linked("a2", 8000, "2026-03-15"),
          name: "Emergency Pot",
          type: "Savings",
          isCashflowLinked: false,
        },
      ],
    });

    const result = await cashflowService.listLinkableAccounts("hh-1");

    expect(prismaMock.account.findMany).toHaveBeenCalledWith({
      where: { householdId: "hh-1", type: { in: ["Current", "Savings"] } },
      include: { balances: { orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 1 } },
      orderBy: { name: "asc" },
    });
    expect(result).toEqual([
      {
        id: "a1",
        name: "Joint Current",
        type: "Current",
        isCashflowLinked: true,
        latestBalance: 4200,
        latestBalanceDate: "2026-04-01",
      },
      {
        id: "a2",
        name: "Emergency Pot",
        type: "Savings",
        isCashflowLinked: false,
        latestBalance: 8000,
        latestBalanceDate: "2026-03-15",
      },
    ]);
  });

  it("returns empty array when no eligible accounts exist", async () => {
    expect(await cashflowService.listLinkableAccounts("hh-1")).toEqual([]);
  });
});

describe("cashflowService.updateAccountCashflowLink", () => {
  it.each([
    ["ValidationError for a non-Current/Savings account", "hh-1", "Pension", ValidationError],
    ["NotFoundError for another household's account", "other", "Current", NotFoundError],
  ] as const)("rejects with %s", async (_label, householdId, type, error) => {
    prismaMock.account.findUnique.mockResolvedValue({ id: "a1", householdId, type } as any);
    await expect(
      cashflowService.updateAccountCashflowLink("hh-1", "a1", true, fakeCtx)
    ).rejects.toThrow(error);
  });

  it("updates isCashflowLinked when valid and returns mapped row", async () => {
    const row = { id: "a1", householdId: "hh-1", name: "Joint Current", type: "Current" };
    prismaMock.account.findUnique
      .mockResolvedValueOnce({ ...row, isCashflowLinked: false } as any)
      .mockResolvedValueOnce({ isCashflowLinked: false } as any);
    prismaMock.$transaction.mockImplementation(async (fn: any) => fn(prismaMock));
    prismaMock.account.update.mockResolvedValue({ ...row, isCashflowLinked: true } as any);
    prismaMock.auditLog.create.mockResolvedValue({} as any);

    const result = await cashflowService.updateAccountCashflowLink("hh-1", "a1", true, fakeCtx);

    expect(prismaMock.account.update).toHaveBeenCalledWith({
      where: { id: "a1" },
      data: { isCashflowLinked: true },
    });
    expect(result).toEqual({
      id: "a1",
      name: "Joint Current",
      type: "Current",
      isCashflowLinked: true,
    });
    expect(prismaMock.auditLog.create).toHaveBeenCalled();
  });
});

describe("cashflowService.bulkUpdateLinkedAccounts", () => {
  it("updates the batch in a fixed number of writes, with one audit row per account", async () => {
    prismaMock.account.findMany
      // eligibility check
      .mockResolvedValueOnce([
        { id: "a1", householdId: "hh-1", type: "Current", isCashflowLinked: false },
        { id: "a2", householdId: "hh-1", type: "Savings", isCashflowLinked: true },
        { id: "a3", householdId: "hh-1", type: "Savings", isCashflowLinked: false },
      ] as any)
      // states before
      .mockResolvedValueOnce([
        { id: "a1", isCashflowLinked: false },
        { id: "a2", isCashflowLinked: true },
        { id: "a3", isCashflowLinked: false },
      ] as any)
      // rows after (any order)
      .mockResolvedValueOnce([
        { id: "a3", name: "Holiday Pot", type: "Savings", isCashflowLinked: true },
        { id: "a2", name: "Emergency Pot", type: "Savings", isCashflowLinked: false },
        { id: "a1", name: "Joint Current", type: "Current", isCashflowLinked: true },
      ] as any);
    prismaMock.$transaction.mockImplementation(async (fn: any) => fn(prismaMock));
    prismaMock.account.updateMany.mockResolvedValue({ count: 1 } as any);
    prismaMock.auditLog.createMany.mockResolvedValue({ count: 3 } as any);

    const updates = [
      { accountId: "a1", isCashflowLinked: true },
      { accountId: "a2", isCashflowLinked: false },
      { accountId: "a3", isCashflowLinked: true },
    ];
    const result = await cashflowService.bulkUpdateLinkedAccounts("hh-1", { updates }, fakeCtx);

    expect(prismaMock.account.update).not.toHaveBeenCalled();
    expect(prismaMock.account.updateMany).toHaveBeenCalledTimes(2);
    expect(prismaMock.account.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["a1", "a3"] }, householdId: "hh-1" },
      data: { isCashflowLinked: true },
    });
    expect(prismaMock.account.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["a2"] }, householdId: "hh-1" },
      data: { isCashflowLinked: false },
    });

    expect(prismaMock.auditLog.createMany).toHaveBeenCalledTimes(1);
    const audit = (prismaMock.auditLog.createMany.mock.calls[0]![0] as any).data as any[];
    expect(audit.map((a) => a.resourceId)).toEqual(["a1", "a2", "a3"]);
    expect(audit[0]).toMatchObject({
      householdId: "hh-1",
      action: "UPDATE_ACCOUNT_CASHFLOW_LINK",
      resource: "account",
      changes: [{ field: "isCashflowLinked", before: false, after: true }],
    });

    // Results follow the request order.
    expect(result.map((r) => [r.id, r.isCashflowLinked])).toEqual([
      ["a1", true],
      ["a2", false],
      ["a3", true],
    ]);
  });

  it("rejects entire batch if any account is ineligible", async () => {
    prismaMock.account.findMany.mockResolvedValue([
      { id: "a1", householdId: "hh-1", type: "Current" },
      { id: "a2", householdId: "hh-1", type: "Pension" },
    ] as any);

    const updates = [
      { accountId: "a1", isCashflowLinked: true },
      { accountId: "a2", isCashflowLinked: true },
    ];
    await expect(
      cashflowService.bulkUpdateLinkedAccounts("hh-1", { updates }, fakeCtx)
    ).rejects.toThrow(ValidationError);
  });
});

// ── Projection ────────────────────────────────────────────────────────────────

describe("cashflowService.getProjection — balances and anchor replay", () => {
  // Single linked Current account, balance £1,000 as of 2026-04-01.
  beforeEach(() => plan({ accounts: [linked("a1", 1000, "2026-04-01")] }));

  const bigRent = {
    committed: [committed("c1", "monthly", "2026-04-05", "Big Rent")],
    periods: [period("committed_item", "c1", 2000)],
  };

  it("starts from the sum of latest linked balances and returns monthCount months", async () => {
    const result = await cashflowService.getProjection("hh-1", { monthCount: 12 });
    expect(result.startingBalance).toBe(1000);
    expect(result.linkedAccountCount).toBe(1);
    expect(result.months).toHaveLength(12);
  });

  it("flags dipBelowZero when balance crosses zero mid-month", async () => {
    plan(bigRent);
    const result = await cashflowService.getProjection("hh-1", { monthCount: 3 });
    expect(result.months[0]?.dipBelowZero).toBe(true);
  });

  it("uses the youngest balance date as the replay anchor", async () => {
    plan({
      accounts: [
        linked("a1", 500, "2026-03-01"),
        linked("a2", 1500, "2026-04-01", { type: "Savings" }),
      ],
    });
    const result = await cashflowService.getProjection("hh-1", { monthCount: 12 });
    expect(result.youngestLinkedBalanceDate).toBe("2026-04-01");
    expect(result.oldestLinkedBalanceDate).toBe("2026-03-01");
    expect(result.startingBalance).toBe(2000);
  });

  it("returns £0 starting balance when no accounts are linked", async () => {
    plan({ accounts: [] });
    const result = await cashflowService.getProjection("hh-1", { monthCount: 12 });
    expect(result.startingBalance).toBe(0);
    expect(result.linkedAccountCount).toBe(0);
  });

  it("does not double-count events when anchor is within the first visible month", async () => {
    // Anchor on the first day of the window: the April-5 bill applies exactly once.
    plan(bigRent);
    const [april] = (await project(2026, 4, 1)).months;
    expect(april?.openingBalance).toBe(1000);
    expect(april?.closingBalance).toBe(-1000);
    expect(april?.netChange).toBe(-2000);
  });

  it("exposes latestKnownBalance equal to the sum of latest linked balances", async () => {
    plan({
      accounts: [
        linked("a1", 1500, "2026-04-11"),
        linked("a2", 800, "2026-04-10", { type: "Savings" }),
      ],
    });
    const result = await cashflowService.getProjection("hh-1", { monthCount: 1 });
    expect(result.latestKnownBalance).toBe(2300);
  });

  it("backwards-replays anchor → window start when anchor is mid-month", async () => {
    // 4200 on 11 Apr − £1,000 income on 5 Apr (undone) = 3200 opening.
    plan({
      accounts: [linked("a1", 4200, "2026-04-11")],
      incomes: [income("i1", "monthly", "2026-04-05", "Salary")],
      periods: [period("income_source", "i1", 1000)],
    });
    const result = await project(2026, 4, 1);
    expect(result.startingBalance).toBe(3200);
    expect(result.latestKnownBalance).toBe(4200);
    expect(result.months[0]?.openingBalance).toBe(3200);
  });

  it("backwards-replay also undoes daily discretionary across the past portion of the month", async () => {
    // £600/mo → £20/day; 10 days (Apr 1–10) walked back adds £200 to 3000.
    plan({
      accounts: [linked("a1", 3000, "2026-04-11")],
      discretionary: [discretionary("d1", "monthly", null, "Food")],
      periods: [period("discretionary_item", "d1", 600)],
    });
    const result = await project(2026, 4, 1);
    expect(result.startingBalance).toBeCloseTo(3200, 5);
    expect(result.latestKnownBalance).toBe(3000);
  });

  it("ignores yearly bills whose first occurrence is in a future year", async () => {
    plan({
      incomes: [income("i1", "yearly", "2030-02-15", "Future Bonus")],
      periods: [period("income_source", "i1", 5000, "2030-01-01")],
    });
    const result = await project(2026, 1, 12);
    expect(result.months.every((m) => m.netChange === 0)).toBe(true);
    expect(result.projectedEndBalance).toBe(1000);
  });
});

describe("cashflowService.getProjection — recurrence expansion", () => {
  it("emits an event every Wednesday for a weekly income source starting 1 Jan 2025", async () => {
    plan({
      incomes: [income("wi1", "weekly", "2025-01-01")],
      periods: [period("income_source", "wi1", 520, "2025-01-01")],
    });
    // Wednesdays: Jan 5 + Feb 4 + Mar 4 = 13.
    expect(totalNet(await project(2025, 1, 3))).toBeCloseTo(13 * 520, 0);
  });

  it("does not emit weekly events before the dueDate (start guard)", async () => {
    plan({
      incomes: [income("wi2", "weekly", "2025-02-01")],
      periods: [period("income_source", "wi2", 200, "2025-02-01")],
    });
    const result = await project(2025, 1, 3);
    expect(result.months[0]!.netChange).toBe(0);
    expect(result.months[1]!.netChange + result.months[2]!.netChange).toBeGreaterThan(0);
  });

  it("emits 4 quarterly events landing in Jan, Apr, Jul and Oct", async () => {
    plan({
      committed: [committed("qb1", "quarterly", "2025-01-15")],
      periods: [period("committed_item", "qb1", 300, "2025-01-01")],
    });
    const result = await project(2025, 1, 12);
    expect(totalNet(result)).toBeCloseTo(-4 * 300, 0);
    expect(result.months.filter((m) => m.netChange !== 0).map((m) => m.month)).toEqual([
      1, 4, 7, 10,
    ]);
  });
});

describe("cashflowService.getProjection — a period can move the payment date", () => {
  beforeEach(() => plan({ committed: [committed("ins", "yearly", "2025-03-10", "Insurance")] }));

  it.each([
    {
      name: "uses a period's dueDate for occurrences inside that period",
      periods: [
        period("committed_item", "ins", 600, "2025-01-01", { endDate: "2026-01-01" }),
        period("committed_item", "ins", 720, "2026-01-01", { dueDate: "2026-06-20" }),
      ],
      months: 24,
      expected: [
        ["2025-3", -600],
        ["2026-6", -720],
      ],
    },
    {
      name: "later periods without a dueDate inherit the moved payment date",
      periods: [
        period("committed_item", "ins", 600, "2025-01-01", { endDate: "2026-01-01" }),
        period("committed_item", "ins", 720, "2026-01-01", {
          endDate: "2027-01-01",
          dueDate: "2026-06-20",
        }),
        period("committed_item", "ins", 800, "2027-01-01"),
      ],
      months: 36,
      expected: [
        ["2025-3", -600],
        ["2026-6", -720],
        ["2027-6", -800],
      ],
    },
    {
      name: "is unchanged when no period sets a dueDate",
      periods: [
        period("committed_item", "ins", 600, "2025-01-01", { endDate: "2026-01-01" }),
        period("committed_item", "ins", 720, "2026-01-01"),
      ],
      months: 24,
      expected: [
        ["2025-3", -600],
        ["2026-3", -720],
      ],
    },
  ])("$name", async ({ periods, months, expected }) => {
    plan({ periods });
    expect(eventMonths(await project(2025, 1, months))).toEqual(expected);
  });
});

// The projection walks whole UTC days. Stored dates are not always midnight:
// an item created without an explicit start date gets a period starting at
// the moment of creation, and balances or disposals can carry a time too.
describe("cashflowService.getProjection — first-day boundary", () => {
  it("counts a payment due on the day its period starts, when the start has a time of day", async () => {
    plan({
      committed: [committed("rent", "monthly", "2025-03-10")],
      // Created at 14:30 on the due day (the routes default startDate to now).
      periods: [period("committed_item", "rent", 100, "2025-03-10T14:30:00.000Z")],
    });
    expect((await project(2025, 3, 1)).months[0]!.netChange).toBe(-100);
  });

  it("keeps later events in the month when an earlier event date carries a time", async () => {
    plan({
      incomes: [income("pay", "weekly", "2025-03-03")],
      committed: [committed("bill", "monthly", "2025-03-20")],
      periods: [
        // Weekly pay whose period started mid-morning on Wednesday 5 March and
        // sets the payment day, so occurrences are stepped from that start.
        period("income_source", "pay", 50, "2025-03-05T09:00:00.000Z", { dueDate: "2025-03-03" }),
        period("committed_item", "bill", 100, "2025-01-01"),
      ],
    });
    // Mondays 10, 17, 24, 31 March pay 50 each; the bill on the 20th is 100.
    expect((await project(2025, 3, 1)).months[0]!.netChange).toBe(100);
  });

  it("matches a one-off whose due date carries a time to its day", async () => {
    plan({
      discretionary: [discretionary("trip", "one_off", "2025-03-15T12:00:00.000Z")],
      periods: [period("discretionary_item", "trip", 250, "2025-03-15T12:00:00.000Z")],
    });
    const result = await project(2025, 3, 1);
    expect(result.months[0]!.netChange).toBe(-250);
    expect(result.tightestDip.date).toBe("2025-03-15");
  });

  it("replays back from a balance recorded mid-day to the start of the month", async () => {
    plan({
      accounts: [linked("acc-1", 1000, "2025-03-15T12:00:00.000Z")],
      committed: [committed("bill", "monthly", "2025-03-10")],
      periods: [period("committed_item", "bill", 100, "2025-01-01")],
    });
    const [march] = (await project(2025, 3, 1)).months;
    // The bill on the 10th was paid before the balance on the 15th: opens 100 higher.
    expect(march!.openingBalance).toBe(1100);
    expect(march!.closingBalance).toBe(1000);
  });
});

describe("cashflowService — discretionary spend in a part month (#350)", () => {
  // Today is 1 July 2026, so August (31 days), September (30), February 2027 (28)
  // and February 2028 (29) all sit inside the 24-month window.
  beforeEach(() => setSystemTime(new Date("2026-07-01T00:00:00Z")));

  const food = (...periods: object[]) =>
    plan({ discretionary: [discretionary("food", "monthly", null)], periods });
  const netFor = async (year: number, month: number) =>
    (await project(year, month, 1)).months[0]!.netChange;
  const monthTotal = async (year: number, month: number) =>
    (await cashflowService.getMonthDetail("hh-1", year, month)).monthlyDiscretionaryTotal;

  it("counts an item that starts mid-month for the days from its start", async () => {
    food(period("discretionary_item", "food", 310, "2026-08-11"));
    // 21 of August's 31 days at 310/31 = 10 a day.
    expect(await netFor(2026, 8)).toBe(-210);
    expect(await monthTotal(2026, 8)).toBe(210);
    expect(await netFor(2026, 9)).toBe(-310);
  });

  it("gives the month detail's daily figure as the part month's average", async () => {
    food(period("discretionary_item", "food", 310, "2026-08-11"));
    const detail = await cashflowService.getMonthDetail("hh-1", 2026, 8);
    expect(detail.amortisedDailyDiscretionary).toBe(Math.round((210 / 31) * 100) / 100);
  });

  it("counts a yearly item that starts mid-month by its monthly share", async () => {
    plan({
      discretionary: [discretionary("subs", "yearly", null)],
      periods: [period("discretionary_item", "subs", 3720, "2026-08-11")],
    });
    // 3720 a year is 310 a month: 21 of August's 31 days.
    expect(await netFor(2026, 8)).toBe(-210);
  });

  it("walks the shortfall window with the same part-month spend", async () => {
    plan({
      accounts: [linked("acc-1", 1000, "2026-07-01")],
      discretionary: [discretionary("food", "monthly", null)],
      periods: [period("discretionary_item", "food", 310, "2026-07-11")],
    });
    // 1 to 31 July: 21 active days at 10 a day.
    const result = await cashflowService.getShortfallItems("hh-1", { windowDays: 31 });
    expect(result.lowest).toEqual({ value: 790, date: "2026-07-31" });
  });

  it("counts an item that ends mid-month only for the days it is active", async () => {
    food(period("discretionary_item", "food", 300, "2020-01-01", { endDate: "2026-09-16" }));
    // 1 to 15 September: 15 of 30 days at 10 a day.
    expect(await netFor(2026, 9)).toBe(-150);
    expect(await monthTotal(2026, 9)).toBe(150);
    expect(await netFor(2026, 10)).toBe(0);
  });

  it("splits a month between the old and new amounts by days", async () => {
    food(
      period("discretionary_item", "food", 300, "2020-01-01", { endDate: "2026-09-11" }),
      period("discretionary_item", "food", 600, "2026-09-11")
    );
    // 10 days at 10 a day, then 20 days at 20 a day.
    expect(await netFor(2026, 9)).toBe(-500);
    expect(await monthTotal(2026, 9)).toBe(500);
  });

  it("gives the month view and the daily replay the same total for a part month", async () => {
    plan({
      accounts: [linked("acc-1", 1000, "2026-08-01")],
      discretionary: [discretionary("food", "monthly", null)],
      periods: [period("discretionary_item", "food", 310, "2026-08-11")],
    });
    const august = (await project(2026, 8, 1)).months[0]!;
    // Opening September replays August day by day from the balance on the 1st.
    const september = (await project(2026, 9, 1)).months[0]!;
    expect(august.closingBalance).toBe(790);
    expect(september.openingBalance).toBe(august.closingBalance);
    const detail = await cashflowService.getMonthDetail("hh-1", 2026, 8);
    expect(detail.endBalance).toBe(790);
    expect(detail.dailyTrace.at(-1)!.balance).toBe(790);
  });

  it.each([
    [2026, 8, 31],
    [2026, 9, 30],
    [2027, 2, 28],
    [2028, 2, 29],
  ])("leaves a whole month unchanged (%i-%i, %i days)", async (year, month) => {
    food(period("discretionary_item", "food", 280, "2020-01-01"));
    expect(await netFor(year, month)).toBe(-280);
    expect(await monthTotal(year, month)).toBe(280);
  });
});

describe("cashflowService.getProjection — rounding", () => {
  it("rounds halfway money values symmetrically with toGBP", async () => {
    // 0.125 and -10.125 are exact in binary, so these are true halfway cases.
    plan({
      accounts: [linked("acc-1", -10.125, "2025-03-01")],
      committed: [committed("fee", "monthly", "2025-03-02")],
      periods: [period("committed_item", "fee", 0.25, "2025-01-01")],
    });
    const result = await project(2025, 3, 1);
    expect(result.latestKnownBalance).toBe(-10.13);
    expect(result.startingBalance).toBe(-10.13);
    expect(result.months[0]!.openingBalance).toBe(-10.13);
    // -10.125 - 0.25 = -10.375 → -10.38 (Math.round would give -10.37).
    expect(result.months[0]!.closingBalance).toBe(-10.38);
    expect(result.months[0]!.netChange).toBe(-0.25);
    expect(result.projectedEndBalance).toBe(-10.38);
    expect(result.tightestDip.value).toBe(-10.38);
  });

  it("rounds the month detail's amortised discretionary spend and daily trace", async () => {
    plan({
      discretionary: [discretionary("food", "monthly", null)],
      periods: [period("discretionary_item", "food", 100)],
    });
    const now = new Date();
    const detail = await cashflowService.getMonthDetail(
      "hh-1",
      now.getUTCFullYear(),
      now.getUTCMonth() + 1
    );
    const days = detail.dailyTrace.length;
    expect(detail.amortisedDailyDiscretionary).toBe(Math.round((100 / days) * 100) / 100);
    for (const point of detail.dailyTrace) {
      expect(Math.round(point.balance * 100) / 100).toBe(point.balance);
    }
  });
});

describe("cashflowService.getProjection — disposal liquidation events", () => {
  const house = (disposalAccountId: string) => ({
    id: "house-1",
    name: "Family Home",
    type: "Property",
    householdId: "hh-1",
    growthRatePct: 0,
    disposedAt: new Date("2026-05-15"),
    disposalAccountId,
    balances: [{ value: 50000, date: new Date("2026-05-01"), createdAt: new Date() }],
  });

  it.each([
    ["a linked account adds the proceeds to netChange", "linked-1", 50000],
    ["an unlinked account does NOT appear in cashflow events", "unlinked-pension", 0],
  ])("asset disposal targeting %s", async (_label, target, expected) => {
    plan({ accounts: [linked("linked-1", 1000, "2026-05-01")], assets: [house(target)] });
    const may = (await project(2026, 5, 2)).months.find((m) => m.year === 2026 && m.month === 5)!;
    // 0% growth, so the proceeds are the 50k balance.
    expect(may.netChange).toBeCloseTo(expected, -1);
  });

  const disposingSavings = (extra: object) =>
    linked("src-sav", 10000, "2026-05-01", {
      type: "Savings",
      isCashflowLinked: false,
      disposalAccountId: "target-cur",
      ...extra,
    });

  it("account disposal proceeds include monthly contribution accrual (#128)", async () => {
    // Accrual runs from "now" to the disposal date, so pin "now" before it.
    setSystemTime(new Date("2026-07-01T00:00:00Z"));
    // £10k @ 5% with £200pm linked contribution, disposed 2026-08-01.
    plan({
      accounts: [
        linked("target-cur", 0, "2026-05-01"),
        disposingSavings({
          growthRatePct: 5,
          disposedAt: new Date("2026-08-01"),
          linkedItems: [{ id: "item-c", spendType: "monthly" }],
        }),
      ],
      periods: [period("discretionary_item", "item-c", 200, "2026-01-01")],
    });
    const aug = (await project(2026, 8, 1)).months[0]!;
    // Without contribution accrual it would be ~£10k + a few quid of growth.
    expect(aug.netChange).toBeGreaterThan(10200);
    expect(aug.netChange).toBeLessThan(10600);
  });

  it("account disposal without its own rate grows at the household's configured rate", async () => {
    // Forecast uses the household's rate for an account with no rate of its own;
    // cashflow must too, or the two views disagree on the proceeds.
    setSystemTime(new Date("2026-07-01T00:00:00Z"));
    plan({
      accounts: [
        linked("target-cur", 0, "2026-05-01"),
        {
          ...disposingSavings({ growthRatePct: null, disposedAt: new Date("2027-07-01") }),
          balances: [
            { value: 10000, date: new Date("2026-07-01"), createdAt: new Date("2026-07-01") },
          ],
        },
      ],
    });
    const julyNetChange = async () => (await project(2027, 7, 1)).months[0]!.netChange;

    plan({ settings: { savingsRatePct: 0 } });
    expect(await julyNetChange()).toBe(10000);

    // About a year at 12% (~£11,268), well clear of the 4% default (~£10,407).
    plan({ settings: { savingsRatePct: 12 } });
    const grown = await julyNetChange();
    expect(grown).toBeGreaterThan(11200);
    expect(grown).toBeLessThan(11300);
  });
});

describe("cashflowService.getProjection — avg monthly surplus excludes partial current month (#117)", () => {
  it("steady-state household → avgMonthlySurplus ≈ steady-state surplus, unskewed by month[0]", async () => {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = now.getUTCMonth() + 1;
    const d = (dd: number) => new Date(Date.UTC(y, m - 1, dd));
    // Steady £2,000 salary, plus a £9k one-off bonus in the current month only.
    plan({
      accounts: [linked("cur-1", 5000, d(1))],
      incomes: [income("sal", "monthly", d(5)), income("bonus", "one_off", d(10))],
      periods: [period("income_source", "sal", 2000), period("income_source", "bonus", 9000)],
    });
    const result = await project(y, m, 4);
    // Average over full months only → 2000, NOT (2000*3 + 11000)/4 = 4250.
    expect(result.avgMonthlySurplus).toBeCloseTo(2000, 5);
  });
});

// ── Month detail ──────────────────────────────────────────────────────────────

describe("cashflowService.getMonthDetail", () => {
  // The current calendar month, so the projection-window check never fails.
  const now = new Date();
  const thisYear = now.getUTCFullYear();
  const thisMonth = now.getUTCMonth() + 1;
  const daysInMonth = new Date(Date.UTC(thisYear, thisMonth, 0)).getUTCDate();
  const d = (dd: number) => new Date(Date.UTC(thisYear, thisMonth - 1, dd));
  const ds = (dd: number) =>
    `${thisYear}-${String(thisMonth).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
  const detail = () => cashflowService.getMonthDetail("hh-1", thisYear, thisMonth);
  const salary = (dueDay: number) => ({
    incomes: [income("i1", "monthly", d(dueDay), "Salary")],
    periods: [period("income_source", "i1", 3000)],
  });

  beforeEach(() => plan({ accounts: [linked("a1", 1000, d(1))], ...salary(25) }));

  it("loads its inputs once, not once for the projection and again for the month", async () => {
    await detail();
    expect(prismaMock.incomeSource.findMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.committedItem.findMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.discretionaryItem.findMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.householdSettings.findUnique).toHaveBeenCalledTimes(1);
    // Linked accounts, plus the disposing accounts.
    expect(prismaMock.account.findMany).toHaveBeenCalledTimes(2);
  });

  it("returns events with running balance and a dailyTrace entry per day", async () => {
    const result = await detail();
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({ label: "Salary", amount: 3000 });
    expect(result.events[0]?.runningBalanceAfter).toBeGreaterThan(0);
    expect(result.dailyTrace).toHaveLength(daysInMonth);
  });

  it("includes amortisedDailyDiscretionary in the response", async () => {
    plan({
      discretionary: [discretionary("d1", "monthly", null, "Food")],
      periods: [period("discretionary_item", "d1", 600)],
    });
    const result = await detail();
    expect(result.monthlyDiscretionaryTotal).toBe(600);
    expect(result.amortisedDailyDiscretionary).toBeCloseTo(600 / daysInMonth, 0);
  });

  it("includes events dated before today in the current month's event list", async () => {
    plan(salary(5));
    const result = await detail();
    expect(result.events.map((e) => e.label)).toContain("Salary");
    expect(result.events.map((e) => e.date)).toContain(ds(5));
  });

  it("computes tightestPoint across the full current month, including past-of-today days", async () => {
    // Rent on day 3 drives a dip before salary on day 25.
    plan({
      accounts: [linked("a1", 500, d(11))],
      committed: [committed("c1", "monthly", d(3), "Rent")],
      incomes: [income("i1", "monthly", d(25), "Salary")],
      periods: [period("committed_item", "c1", 2000), period("income_source", "i1", 3000)],
    });
    expect((await detail()).tightestPoint.day).toBe(3);
  });

  it("excludes monthly/yearly discretionary from event list", async () => {
    plan({
      discretionary: [
        discretionary("d1", "monthly", null, "Food"),
        discretionary("d2", "one_off", d(12), "Concert"),
      ],
      periods: [period("discretionary_item", "d1", 600), period("discretionary_item", "d2", 80)],
    });
    const labels = (await detail()).events.map((e) => e.label);
    expect(labels).toContain("Concert");
    expect(labels).not.toContain("Food");
  });
});

// ── Shortfall ─────────────────────────────────────────────────────────────────

describe("cashflowService.getShortfallItems", () => {
  const shortfall = () => cashflowService.getShortfallItems("hh-1", { windowDays: 30 });
  const bills = (...rows: Array<[id: string, name: string, dueIn: number, amount: number]>) => ({
    committed: rows.map(([id, name, dueIn]) =>
      committed(id, "monthly", daysFromToday(dueIn), name)
    ),
    periods: rows.map(([id, , , amount]) => period("committed_item", id, amount)),
  });

  it("returns empty items + zero counts when household has no linked accounts", async () => {
    const result = await shortfall();
    expect(result.items).toEqual([]);
    expect(result.linkedAccountCount).toBe(0);
    expect(result.balanceToday).toBe(0);
  });

  it("returns no shortfall items when balance comfortably covers all events in window", async () => {
    plan({
      accounts: [linked("a1", 5000, daysFromToday(0))],
      ...bills(["c1", "Mortgage", 5, 1200]),
    });
    const result = await shortfall();
    expect(result.items).toEqual([]);
    expect(result.linkedAccountCount).toBe(1);
    expect(result.balanceToday).toBe(5000);
  });

  it("emits a committed-tier ShortfallItem when a bill drops the balance below zero", async () => {
    plan({
      accounts: [linked("a1", 100, daysFromToday(0))],
      ...bills(["c1", "Council Tax", 7, 420]),
    });
    const result = await shortfall();
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      itemType: "committed_item",
      itemId: "c1",
      itemName: "Council Tax",
      tierKey: "committed",
      amount: 420,
    });
    expect(result.lowest.value).toBeLessThan(0);
  });

  it("sorts uncovered items by dueDate asc, ties by name", async () => {
    plan({
      accounts: [linked("a1", 0, daysFromToday(0))],
      ...bills(
        ["c1", "Zebra Bill", 5, 50],
        ["c2", "Apple Bill", 5, 50],
        ["c3", "Middle Bill", 10, 50]
      ),
    });
    expect((await shortfall()).items.map((i) => i.itemName)).toEqual([
      "Apple Bill",
      "Zebra Bill",
      "Middle Bill",
    ]);
  });

  // Anchor replay: a past snapshot replays forward to today, a future one backward.
  // One monthly bill whose single in-window occurrence makes today's balance exact.
  it.each([
    ["forward when the latest balance is dated in the past", -20, -3, 800],
    ["backward when the latest balance is dated in the future", 15, 5, 1200],
  ])("replays %s", async (_label, anchorIn, dueIn, expected) => {
    plan({
      accounts: [linked("a1", 1000, daysFromToday(anchorIn))],
      ...bills(["c1", "Council Tax", dueIn, 200]),
    });
    expect((await shortfall()).balanceToday).toBe(expected);
  });

  it("amortises the discretionary baseline across the past-replay window", async () => {
    plan({
      accounts: [linked("a1", 1000, daysFromToday(-20))],
      discretionary: [
        { ...discretionary("d1", "monthly", null, "Spending"), subcategoryId: "sub-1" },
      ],
      periods: [period("discretionary_item", "d1", 3000)],
    });
    // 20 days of daily discretionary spend were drawn down since the snapshot.
    expect((await shortfall()).balanceToday).toBeLessThan(1000);
  });
});
