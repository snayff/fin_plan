import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { prisma } from "../config/database.js";
import { createTestHousehold } from "../test/helpers/test-db.js";
import { waterfallService } from "./waterfall.service.js";
import type { ActorCtx } from "./audit.service.js";

// Runs against the real database: item CRUD, amount periods, ownership checks
// and the Savings account link, asserted on the rows they leave behind. The
// mocked waterfall.service.test.ts keeps the summary arithmetic and the
// failure paths only a mock can reach.

const DUE = new Date("2026-01-01");
let hh: string;
let foreignHh: string;
let ctx: ActorCtx;
let sub: Record<"income" | "incomeOther" | "committed" | "savings" | "other" | "gifts", string>;
let savingsAccountId: string;
let currentAccountId: string;
let foreignAccountId: string;
let foreignItemId: string;
let foreignPeriodId: string;

beforeAll(async () => {
  hh = (await createTestHousehold()).id;
  foreignHh = (await createTestHousehold()).id;
  ctx = { householdId: hh, actorId: "test-user", actorName: "Test User" };
  const mk = (tier: "income" | "committed" | "discretionary", name: string, extra = {}) =>
    prisma.subcategory.create({ data: { householdId: hh, tier, name, sortOrder: 0, ...extra } });
  sub = {
    income: (await mk("income", "Salary")).id,
    incomeOther: (await mk("income", "Other", { sortOrder: 1 })).id,
    committed: (await mk("committed", "Housing")).id,
    savings: (await mk("discretionary", "Savings", { isLocked: true })).id,
    other: (await mk("discretionary", "Other")).id,
    gifts: (await mk("discretionary", "Gifts", { lockedByPlanner: true })).id,
  };
  const account = (householdId: string, name: string, type: "Savings" | "Current") =>
    prisma.account.create({ data: { householdId, name, type } }).then((a) => a.id);
  savingsAccountId = await account(hh, "ISA", "Savings");
  currentAccountId = await account(hh, "Current", "Current");
  foreignAccountId = await account(foreignHh, "Foreign ISA", "Savings");

  const foreignSub = await prisma.subcategory.create({
    data: { householdId: foreignHh, tier: "committed", name: "Housing", sortOrder: 0 },
  });
  const foreignItem = await waterfallService.createCommitted(
    foreignHh,
    {
      name: "Foreign rent",
      amount: 900,
      spendType: "monthly",
      dueDate: DUE,
      subcategoryId: foreignSub.id,
    },
    { ...ctx, householdId: foreignHh }
  );
  foreignItemId = foreignItem.id;
  foreignPeriodId = (
    await prisma.itemAmountPeriod.findFirstOrThrow({ where: { itemId: foreignItemId } })
  ).id;
});

afterAll(async () => {
  const householdId = { in: [hh, foreignHh] };
  await prisma.auditLog.deleteMany({ where: { householdId } });
  await prisma.itemAmountPeriod.deleteMany({ where: { householdId } });
  await prisma.household.deleteMany({ where: { id: householdId } });
});

const income = (name = "Salary") =>
  waterfallService.createIncome(
    hh,
    { name, amount: 1000, frequency: "monthly", dueDate: DUE, subcategoryId: sub.income },
    ctx
  );
const committed = (name = "Rent") =>
  waterfallService.createCommitted(
    hh,
    { name, amount: 500, spendType: "monthly", dueDate: DUE, subcategoryId: sub.committed },
    ctx
  );
const discretionary = (
  name: string,
  extra: { subcategoryId?: string; linkedAccountId?: string } = {}
) =>
  waterfallService.createDiscretionary(
    hh,
    { name, amount: 250, spendType: "monthly", subcategoryId: sub.savings, ...extra },
    ctx
  );
const periodsOf = (itemId: string) =>
  prisma.itemAmountPeriod.findMany({ where: { itemId }, orderBy: { startDate: "asc" } });
const auditFor = (action: string, resourceId: string) =>
  prisma.auditLog.findFirst({ where: { householdId: hh, action, resourceId } });

describe("create", () => {
  it("createIncome falls back to the income 'Other' subcategory and opens the period from startDate", async () => {
    const item = await waterfallService.createIncome(
      hh,
      {
        name: "Bonus",
        amount: 1200,
        frequency: "yearly",
        dueDate: new Date("2026-03-01"),
        startDate: new Date("2026-01-01"),
      },
      ctx
    );
    expect(item.subcategoryId).toBe(sub.incomeOther);
    expect(await periodsOf(item.id)).toEqual([
      expect.objectContaining({
        householdId: hh,
        itemType: "income_source",
        startDate: new Date("2026-01-01"),
        endDate: null,
        amount: 1200,
      }),
    ]);
  });

  it.each([
    ["income", () => income("Audited pay"), "CREATE_INCOME_SOURCE", "income_source"],
    ["committed", () => committed("Audited rent"), "CREATE_COMMITTED_ITEM", "committed_item"],
    [
      "discretionary",
      () => discretionary("Audited saving"),
      "CREATE_DISCRETIONARY_ITEM",
      "discretionary_item",
    ],
  ] as const)(
    "creates a %s item with an open period starting today and an audit row",
    async (_tier, create, action, itemType) => {
      // Period start dates are stored as UTC calendar days.
      const today = new Date(new Date().toISOString().slice(0, 10));
      const item = await create();
      const [period] = await periodsOf(item.id);
      expect(period).toMatchObject({ itemType, endDate: null });
      expect(period!.startDate).toEqual(today);
      expect(await auditFor(action, item.id)).toMatchObject({ actorId: "test-user" });
    }
  );

  it("rejects a subcategory the Gifts planner owns", async () => {
    await expect(discretionary("Gift", { subcategoryId: sub.gifts })).rejects.toThrow(
      "managed by the Gifts planner"
    );
  });
});

describe("list", () => {
  it("enriches items with the active period amount and lifecycle state", async () => {
    const item = await committed("Listed rent");
    const found = (await waterfallService.listCommitted(hh)).find((i) => i.id === item.id);
    expect(found).toMatchObject({ amount: 500, lifecycleState: "active" });
    expect(found!.periods).toHaveLength(1);
    const pay = await income("Listed pay");
    expect((await waterfallService.listIncome(hh)).find((i) => i.id === pay.id)?.amount).toBe(1000);
    expect((await waterfallService.getIncome(hh, pay.id)).amount).toBe(1000);
  });

  it("listDiscretionaryStale leaves out planner-owned items that listDiscretionary includes", async () => {
    const planner = await prisma.discretionaryItem.create({
      data: {
        householdId: hh,
        subcategoryId: sub.gifts,
        name: "Planner gift",
        isPlannerOwned: true,
      },
    });
    const ids = async (list: Promise<{ id: string }[]>) => (await list).map((i) => i.id);
    expect(await ids(waterfallService.listDiscretionary(hh))).toContain(planner.id);
    expect(await ids(waterfallService.listDiscretionaryStale(hh))).not.toContain(planner.id);
  });
});

describe("update", () => {
  it("writes amount to the current period, other fields to the item, and stamps lastReviewedAt", async () => {
    const item = await income("Pay to update");
    const [period] = await periodsOf(item.id);
    await waterfallService.updateIncome(hh, item.id, { amount: 1500, frequency: "yearly" }, ctx);

    const row = await prisma.incomeSource.findUniqueOrThrow({ where: { id: item.id } });
    expect(row.frequency).toBe("yearly");
    expect(row.lastReviewedAt.getTime()).toBeGreaterThanOrEqual(item.lastReviewedAt.getTime());
    expect(await periodsOf(item.id)).toEqual([
      expect.objectContaining({ id: period!.id, amount: 1500 }),
    ]);
  });

  it("opens a period starting today when the item has no effective period", async () => {
    const item = await committed("No period");
    await prisma.itemAmountPeriod.deleteMany({ where: { itemId: item.id } });
    await waterfallService.updateCommitted(hh, item.id, { amount: 99 }, ctx);
    expect(await periodsOf(item.id)).toEqual([
      expect.objectContaining({ amount: 99, endDate: null, itemType: "committed_item" }),
    ]);
  });

  it("leaves periods alone when amount is omitted", async () => {
    const item = await committed("Rename me");
    const before = await periodsOf(item.id);
    await waterfallService.updateCommitted(hh, item.id, { name: "Renamed" }, ctx);
    expect(await periodsOf(item.id)).toEqual(before);
    expect((await prisma.committedItem.findUniqueOrThrow({ where: { id: item.id } })).name).toBe(
      "Renamed"
    );
  });

  it("updateDiscretionary persists amount and dueDate", async () => {
    const item = await discretionary("Dated", { subcategoryId: sub.other });
    const due = new Date("2026-09-01");
    await waterfallService.updateDiscretionary(hh, item.id, { amount: 75, dueDate: due }, ctx);
    const row = await prisma.discretionaryItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(row.dueDate).toEqual(due);
    expect((await periodsOf(item.id))[0]!.amount).toBe(75);
  });
});

describe("confirm", () => {
  it.each([
    ["confirmIncome", () => income("Confirm pay"), "income-source"],
    ["confirmCommitted", () => committed("Confirm rent"), "committed-item"],
    ["confirmDiscretionary", () => discretionary("Confirm saving"), "discretionary-item"],
  ] as const)("%s stamps lastReviewedAt and audits", async (method, create, resource) => {
    const item = await create();
    const result = await waterfallService[method](hh, item.id, ctx);
    expect(result.lastReviewedAt.getTime()).toBeGreaterThanOrEqual(item.lastReviewedAt.getTime());
    expect(await auditFor("CONFIRM_WATERFALL_ITEM", item.id)).toMatchObject({ resource });
  });

  it.each(["confirmCommitted", "confirmDiscretionary"] as const)(
    "%s gives 404 for another household's item",
    async (method) => {
      await expect(waterfallService[method](hh, foreignItemId, ctx)).rejects.toThrow("not found");
    }
  );
});

describe("delete", () => {
  it.each([
    ["deleteIncome", () => income("Doomed pay"), "income_source"],
    ["deleteCommitted", () => committed("Doomed rent"), "committed_item"],
    ["deleteDiscretionary", () => discretionary("Doomed saving"), "discretionary_item"],
  ] as const)("%s removes the item and its periods", async (method, create, itemType) => {
    const item = await create();
    await waterfallService[method](hh, item.id, ctx);
    expect(await periodsOf(item.id)).toEqual([]);
    await expect(waterfallService.listItemPeriods(hh, itemType, item.id)).rejects.toThrow(
      "not found"
    );
  });

  it("deleteCommitted gives 404 for another household's item and keeps it", async () => {
    await expect(waterfallService.deleteCommitted(hh, foreignItemId, ctx)).rejects.toThrow(
      "Committed item not found"
    );
    expect(await prisma.committedItem.findUnique({ where: { id: foreignItemId } })).not.toBeNull();
  });
});

describe("planner-owned discretionary items", () => {
  let plannerId: string;
  beforeAll(async () => {
    plannerId = (
      await prisma.discretionaryItem.create({
        data: {
          householdId: hh,
          subcategoryId: sub.savings,
          name: "Gift plan",
          isPlannerOwned: true,
        },
      })
    ).id;
  });

  it.each([
    ["update", () => waterfallService.updateDiscretionary(hh, plannerId, { name: "x" }, ctx)],
    [
      "link",
      () =>
        waterfallService.updateDiscretionary(
          hh,
          plannerId,
          { linkedAccountId: savingsAccountId },
          ctx
        ),
    ],
    ["delete", () => waterfallService.deleteDiscretionary(hh, plannerId, ctx)],
  ] as const)("rejects %s", async (_op, run) => {
    await expect(run()).rejects.toThrow("managed by the Gifts planner");
    expect(await prisma.discretionaryItem.findUnique({ where: { id: plannerId } })).toMatchObject({
      name: "Gift plan",
      linkedAccountId: null,
    });
  });
});

describe("linkedAccountId", () => {
  it("links a Savings item to a Savings account, and lists the account summary", async () => {
    const item = await discretionary("ISA top-up", { linkedAccountId: savingsAccountId });
    expect(item.linkedAccountId).toBe(savingsAccountId);
    const plain = await discretionary("Misc", { subcategoryId: sub.other });
    const list = await waterfallService.listDiscretionary(hh);
    expect(list.find((i) => i.id === item.id)?.linkedAccount).toEqual({
      id: savingsAccountId,
      name: "ISA",
      type: "Savings",
    });
    expect(list.find((i) => i.id === plain.id)?.linkedAccount).toBeNull();
    expect((await waterfallService.getDiscretionary(hh, item.id)).linkedAccount?.id).toBe(
      savingsAccountId
    );
  });

  it.each([
    [
      "the subcategory is not Savings",
      () => sub.other,
      () => savingsAccountId,
      /Savings subcategory/,
    ],
    [
      "the account is a Current account",
      () => sub.savings,
      () => currentAccountId,
      /Savings, StocksAndShares, or Pension/,
    ],
    [
      "the account does not exist",
      () => sub.savings,
      () => "cxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
      /not found/i,
    ],
    ["the account is another household's", () => sub.savings, () => foreignAccountId, /not found/i],
  ])(
    "create rejects a link when %s, creating nothing",
    async (label, subcategoryId, accountId, error) => {
      const name = `Bad link: ${label}`;
      await expect(
        discretionary(name, { subcategoryId: subcategoryId(), linkedAccountId: accountId() })
      ).rejects.toThrow(error);
      expect(
        await prisma.discretionaryItem.findFirst({ where: { householdId: hh, name } })
      ).toBeNull();
    }
  );

  // An explicit own Savings subcategory must not let a foreign account slip through.
  it.each([false, true])(
    "update rejects a foreign account (explicit subcategoryId: %p)",
    async (explicit) => {
      const item = await discretionary("Own allocation", { subcategoryId: sub.savings });
      const data = explicit ? { subcategoryId: sub.savings } : {};
      await expect(
        waterfallService.updateDiscretionary(
          hh,
          item.id,
          { ...data, linkedAccountId: foreignAccountId },
          ctx
        )
      ).rejects.toThrow(/not found/i);
      const row = await prisma.discretionaryItem.findUniqueOrThrow({ where: { id: item.id } });
      expect(row.linkedAccountId).toBeNull();
    }
  );

  it("update links an own account, and moving out of Savings auto-nulls the link", async () => {
    const item = await discretionary("Linked later", { subcategoryId: sub.savings });
    const linked = await waterfallService.updateDiscretionary(
      hh,
      item.id,
      { linkedAccountId: savingsAccountId },
      ctx
    );
    expect(linked.linkedAccountId).toBe(savingsAccountId);
    const moved = await waterfallService.updateDiscretionary(
      hh,
      item.id,
      { subcategoryId: sub.other },
      ctx
    );
    expect(moved.linkedAccountId).toBeNull();
  });
});

describe("item amount periods check ownership", () => {
  it("lists an owned item's periods", async () => {
    const item = await income("Period pay");
    const periods = await waterfallService.listItemPeriods(hh, "income_source", item.id);
    expect(periods.map((p) => p.amount)).toEqual([1000]);
  });

  it.each([
    ["another household's item", "committed_item", () => foreignItemId, "Committed item not found"],
    ["an unknown item type", "bogus", () => foreignItemId, "Unknown item type"],
  ])("gives 404 listing %s", async (_label, itemType, itemId, error) => {
    await expect(waterfallService.listItemPeriods(hh, itemType, itemId())).rejects.toThrow(error);
  });

  it("refuses to create, update or delete periods on another household's item", async () => {
    const period = { itemType: "committed_item" as const, itemId: foreignItemId };
    await expect(
      waterfallService.createItemPeriod(hh, { ...period, startDate: new Date(), amount: 5 }, ctx)
    ).rejects.toThrow("Committed item not found");
    await expect(
      waterfallService.updateItemPeriod(hh, foreignPeriodId, { amount: 10 }, ctx)
    ).rejects.toThrow("Period not found");
    await expect(waterfallService.deleteItemPeriod(hh, foreignPeriodId, ctx)).rejects.toThrow(
      "Period not found"
    );
    expect(await periodsOf(foreignItemId)).toEqual([
      expect.objectContaining({ id: foreignPeriodId, amount: 900 }),
    ]);
  });

  it("creates and updates periods on an owned item", async () => {
    const item = await committed("Stepped rent");
    const next = await waterfallService.createItemPeriod(
      hh,
      {
        itemType: "committed_item",
        itemId: item.id,
        startDate: new Date("2999-01-01"),
        amount: 600,
      },
      ctx
    );
    await waterfallService.updateItemPeriod(hh, next.id, { amount: 650 }, ctx);
    expect((await periodsOf(item.id)).map((p) => p.amount)).toEqual([500, 650]);
  });

  it.each([
    ["income_source", () => income("Last-period pay"), "incomeSource"],
    ["committed_item", () => committed("Last-period rent"), "committedItem"],
    ["discretionary_item", () => discretionary("Last-period saving"), "discretionaryItem"],
  ] as const)("deleting a %s's last period deletes the item", async (_type, create, model) => {
    const item = await create();
    const [period] = await periodsOf(item.id);
    await waterfallService.deleteItemPeriod(hh, period!.id, ctx);
    expect(await (prisma[model] as any).findUnique({ where: { id: item.id } })).toBeNull();
  });

  it("deleting one of several periods keeps the item", async () => {
    const item = await committed("Two-period rent");
    const next = await waterfallService.createItemPeriod(
      hh,
      {
        itemType: "committed_item",
        itemId: item.id,
        startDate: new Date("2999-01-01"),
        amount: 700,
      },
      ctx
    );
    await waterfallService.deleteItemPeriod(hh, next.id, ctx);
    expect(await prisma.committedItem.findUnique({ where: { id: item.id } })).not.toBeNull();
    expect(await periodsOf(item.id)).toEqual([expect.objectContaining({ endDate: null })]);
  });
});

describe("deleteAll", () => {
  it("wipes every item, period and subcategory of the household only, with one audit row", async () => {
    const wipeHh = (await createTestHousehold()).id;
    const wipeCtx = { ...ctx, householdId: wipeHh };
    try {
      const s = await prisma.subcategory.create({
        data: { householdId: wipeHh, tier: "committed", name: "Housing", sortOrder: 0 },
      });
      await waterfallService.createCommitted(
        wipeHh,
        { name: "Rent", amount: 1, spendType: "monthly", dueDate: DUE, subcategoryId: s.id },
        wipeCtx
      );

      await waterfallService.deleteAll(wipeHh, wipeCtx);

      const where = { householdId: wipeHh };
      expect(await prisma.committedItem.count({ where })).toBe(0);
      expect(await prisma.itemAmountPeriod.count({ where })).toBe(0);
      expect(await prisma.subcategory.count({ where })).toBe(0);
      expect(await prisma.committedItem.count({ where: { id: foreignItemId } })).toBe(1);
      expect(
        await prisma.auditLog.findFirst({ where: { ...where, action: "DELETE_ALL_WATERFALL" } })
      ).toMatchObject({ resource: "waterfall", resourceId: wipeHh, actorId: "test-user" });
    } finally {
      await prisma.auditLog.deleteMany({ where: { householdId: wipeHh } });
      await prisma.household.delete({ where: { id: wipeHh } });
    }
  });
});

describe("schema: DiscretionaryItem.linkedAccountId + HouseholdSettings asset rates", () => {
  it("nulls linkedAccountId when the account is deleted (ON DELETE SET NULL)", async () => {
    const acc = await prisma.account.create({
      data: { householdId: hh, name: "Temp", type: "Savings" },
    });
    const item = await prisma.discretionaryItem.create({
      data: {
        householdId: hh,
        subcategoryId: sub.savings,
        name: "Temp link",
        linkedAccountId: acc.id,
      },
    });
    await prisma.account.delete({ where: { id: acc.id } });
    const reloaded = await prisma.discretionaryItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(reloaded.linkedAccountId).toBeNull();
  });

  it("Account no longer carries monthlyContribution", async () => {
    const acc = await prisma.account.findUniqueOrThrow({ where: { id: savingsAccountId } });
    expect(acc).not.toHaveProperty("monthlyContribution");
  });

  it("HouseholdSettings defaults the asset growth rates", async () => {
    const settings = await prisma.householdSettings.create({ data: { householdId: hh } });
    expect(settings).toMatchObject({
      propertyRatePct: 3.5,
      vehicleRatePct: -15,
      otherAssetRatePct: 0,
    });
  });
});
