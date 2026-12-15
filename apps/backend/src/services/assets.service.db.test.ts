import { describe, it, expect, beforeAll } from "bun:test";
import { prisma } from "../config/database.js";
import { createTestHousehold } from "../test/helpers/test-db.js";
import type { ActorCtx } from "./audit.service.js";
import { assetsService } from "./assets.service.js";

// Runs against the real database: opening balances, the balance-entry lifecycle
// and the ISA columns are asserted on the rows written, not on Prisma call shapes.
let householdId: string;
let ctx: ActorCtx;

beforeAll(async () => {
  householdId = (await createTestHousehold()).id;
  ctx = {
    householdId,
    actorId: "user-1",
    actorName: "Jane Smith",
    ipAddress: "127.0.0.1",
    userAgent: "bun:test",
  };
});

const member = (name: string, hh = householdId) =>
  prisma.member.create({ data: { householdId: hh, name } });

const HOLDINGS = {
  asset: {
    create: (initialValueDate?: string) =>
      assetsService.createAsset(
        householdId,
        { name: "Family Home", type: "Property", initialValue: 1000, initialValueDate },
        ctx
      ),
    reviewedAt: async (id: string) =>
      (await prisma.asset.findUniqueOrThrow({ where: { id } })).lastReviewedAt,
    record: assetsService.recordAssetBalance,
    list: assetsService.listAssetBalances,
    update: assetsService.updateAssetBalance,
    remove: assetsService.deleteAssetBalance,
    confirm: assetsService.confirmAsset,
    removeItem: assetsService.deleteAsset,
  },
  account: {
    create: (initialValueDate?: string) =>
      assetsService.createAccount(
        householdId,
        { name: "Current", type: "Current", initialValue: 1000, initialValueDate },
        ctx
      ),
    reviewedAt: async (id: string) =>
      (await prisma.account.findUniqueOrThrow({ where: { id } })).lastReviewedAt,
    record: assetsService.recordAccountBalance,
    list: assetsService.listAccountBalances,
    update: assetsService.updateAccountBalance,
    remove: assetsService.deleteAccountBalance,
    confirm: assetsService.confirmAccount,
    removeItem: assetsService.deleteAccount,
  },
};

describe.each(["asset", "account"] as const)("%s balances (database)", (kind) => {
  const api = HOLDINGS[kind];

  it("opens with the initial value on initialValueDate, else today", async () => {
    const dated = await api.create("2026-01-15");
    const undated = await api.create();

    expect(await api.list(householdId, dated.id)).toMatchObject([
      { value: 1000, date: new Date("2026-01-15") },
    ]);
    const [opening] = await api.list(householdId, undated.id);
    expect(opening!.date.toISOString().slice(0, 10)).toBe(new Date().toISOString().slice(0, 10));
  });

  it("records, lists newest first, patches only supplied fields and deletes", async () => {
    const { id } = await api.create("2026-01-15");
    expect(await api.reviewedAt(id)).toBeNull();

    const recorded = await api.record(
      householdId,
      id,
      { value: 2500, date: "2026-02-02", note: "payday" },
      ctx
    );
    expect(recorded).toMatchObject({ value: 2500, note: "payday" });
    expect(await api.reviewedAt(id)).toBeInstanceOf(Date);
    expect((await api.list(householdId, id)).map((b) => b.value)).toEqual([2500, 1000]);

    await api.update(householdId, id, recorded.id, { value: 3000, date: "2026-03-01" }, ctx);
    const patched = await api.update(householdId, id, recorded.id, { note: null }, ctx);
    expect(patched).toMatchObject({ value: 3000, date: new Date("2026-03-01"), note: null });

    await api.remove(householdId, id, recorded.id, ctx);
    expect((await api.list(householdId, id)).map((b) => b.value)).toEqual([1000]);
  });

  it("records the removed entry's fields in the delete's audit row", async () => {
    const { id } = await api.create("2026-01-15");
    const entry = await api.record(
      householdId,
      id,
      { value: 2500, date: "2026-02-02", note: "payday" },
      ctx
    );

    await api.remove(householdId, id, entry.id, ctx);

    const rows = await prisma.auditLog.findMany({
      where: { householdId, action: `DELETE_${kind.toUpperCase()}_BALANCE`, resourceId: entry.id },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.changes).toEqual(
      expect.arrayContaining([
        { field: "value", before: 2500 },
        { field: "date", before: "2026-02-02T00:00:00.000Z" },
        { field: "note", before: "payday" },
      ])
    );
  });

  it("deleting a missing or foreign entry throws not found and writes no audit row", async () => {
    const { id } = await api.create();
    const [entry] = await api.list(householdId, id);
    const otherId = (await createTestHousehold()).id;
    const deleteRows = () =>
      prisma.auditLog.count({ where: { action: `DELETE_${kind.toUpperCase()}_BALANCE` } });
    const before = await deleteRows();

    await expect(api.remove(householdId, id, "missing-balance", ctx)).rejects.toThrow(
      "Balance not found"
    );
    await expect(api.remove(otherId, id, entry!.id, ctx)).rejects.toThrow("Balance not found");

    expect(await deleteRows()).toBe(before);
    expect(await api.list(householdId, id)).toHaveLength(1);
  });

  it("confirms the item as reviewed, then deletes it", async () => {
    const { id } = await api.create();

    await api.confirm(householdId, id, ctx);
    expect(await api.reviewedAt(id)).toBeInstanceOf(Date);

    await api.removeItem(householdId, id, ctx);
    await expect(api.list(householdId, id)).rejects.toThrow("not found");
  });

  it("masks another household's entries as not found", async () => {
    const { id } = await api.create();
    const [entry] = await api.list(householdId, id);
    const otherId = (await createTestHousehold()).id;

    await expect(api.list(otherId, id)).rejects.toThrow("not found");
    await expect(api.update(otherId, id, entry!.id, { value: 1 }, ctx)).rejects.toThrow(
      "Balance not found"
    );
    await expect(api.remove(otherId, id, entry!.id, ctx)).rejects.toThrow("Balance not found");
    expect(await api.list(householdId, id)).toHaveLength(1);
  });
});

describe("account ISA fields (database)", () => {
  it("default to not-ISA with no year contribution", async () => {
    const acc = await assetsService.createAccount(
      householdId,
      { name: "Current", type: "Current" },
      ctx
    );
    expect(acc).toMatchObject({ isISA: false, isaYearContribution: null });
    // No initialValue: no opening balance is written.
    expect(await assetsService.listAccountBalances(householdId, acc.id)).toEqual([]);
  });

  it("are persisted on create and can be zeroed on update", async () => {
    const { id: memberId } = await member("Alice");
    const acc = await assetsService.createAccount(
      householdId,
      { name: "Cash ISA", type: "Savings", memberId, isISA: true, isaYearContribution: 5000 },
      ctx
    );
    expect(acc).toMatchObject({ isISA: true, isaYearContribution: 5000 });

    const updated = await assetsService.updateAccount(
      householdId,
      acc.id,
      { isaYearContribution: 0 },
      ctx
    );
    expect(updated.isaYearContribution).toBe(0);
    // No linked items: the allowance summary needs no amount lookup.
    const { byMember } = await assetsService.getIsaAllowanceSummary(householdId);
    expect(byMember).toMatchObject([{ memberId, used: 0, forecast: 0 }]);
  });
});

describe("assetsService.getIsaAllowanceSummary (database)", () => {
  const today = new Date("2026-08-01");

  it("returns an empty byMember list, at the default limit, with no ISA accounts", async () => {
    const summary = await assetsService.getIsaAllowanceSummary(
      (await createTestHousehold()).id,
      today
    );
    expect(summary).toMatchObject({ byMember: [], annualLimit: 20000, memberlessIsaCount: 0 });
  });

  it("groups ISAs by member alphabetically, forecasts linked items and skips non-ISAs", async () => {
    const hh = (await createTestHousehold()).id;
    const [bob, alice, carol] = await Promise.all([
      member("Bob", hh),
      member("Alice", hh),
      member("Carol", hh),
    ]);
    const isa = (memberId: string, isaYearContribution: number) =>
      prisma.account.create({
        data: {
          householdId: hh,
          memberId,
          name: "ISA",
          type: "Savings",
          isISA: true,
          isaYearContribution,
        },
      });
    const aliceIsa = await isa(alice.id, 12400);
    await isa(bob.id, 14000);
    // A member-less ISA cannot be attributed: counted as a data-quality signal (#143).
    await prisma.account.create({
      data: { householdId: hh, name: "Orphan ISA", type: "Savings", isISA: true },
    });
    await prisma.account.create({
      data: { householdId: hh, memberId: carol.id, name: "Plain", type: "Savings" },
    });
    // A yearly top-up due inside the tax year is forecast on top of what is used.
    const sub = await prisma.subcategory.create({
      data: { householdId: hh, tier: "discretionary", name: "Savings", sortOrder: 0 },
    });
    const item = await prisma.discretionaryItem.create({
      data: {
        householdId: hh,
        subcategoryId: sub.id,
        name: "ISA top-up",
        spendType: "yearly",
        dueDate: new Date("2026-12-01"),
        linkedAccountId: aliceIsa.id,
      },
    });
    await prisma.itemAmountPeriod.create({
      data: {
        householdId: hh,
        itemType: "discretionary_item",
        itemId: item.id,
        startDate: new Date("2026-01-01"),
        amount: 1200,
      },
    });

    const { byMember, memberlessIsaCount } = await assetsService.getIsaAllowanceSummary(hh, today);

    expect(memberlessIsaCount).toBe(1);
    expect(byMember.map((m) => [m.name, m.used])).toEqual([
      ["Alice", 12400],
      ["Bob", 14000],
    ]);
    expect(byMember[0]).toMatchObject({
      forecast: 1200,
      forecastedYearTotal: 13600,
      estimatedFlag: false,
    });
    expect(byMember[0]!.monthlyPlanned).toBeGreaterThan(0);
    expect(byMember[1]).toMatchObject({ forecast: 0, monthlyPlanned: 0 });
  });
});
