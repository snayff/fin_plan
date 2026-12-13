import { describe, it, expect, beforeEach, mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));

const { periodService } = await import("./period.service.js");

const HH = "hh-1";
const CTX = { householdId: HH, actorId: "user-1", actorName: "Test" };
const SCOPE = {
  where: { householdId: HH, itemType: "committed_item" as const, itemId: "item-1" },
  orderBy: { startDate: "asc" },
};

/** A committed_item period for item-1; `end` null means open-ended. */
function p(id: string, start: string, end: string | null, amount: number, extra: object = {}) {
  return {
    id,
    householdId: HH,
    itemType: "committed_item" as const,
    itemId: "item-1",
    startDate: new Date(start),
    endDate: end === null ? null : new Date(end),
    amount,
    createdAt: new Date(),
    ...extra,
  };
}

const periods = (...rows: object[]) =>
  prismaMock.itemAmountPeriod.findMany.mockResolvedValue(rows as any);
const owned = (row: object | null) =>
  prismaMock.itemAmountPeriod.findFirst.mockResolvedValue(row as any);

const create = (startDate: string, endDate?: string) =>
  periodService.createPeriod(
    HH,
    {
      itemType: "committed_item" as const,
      itemId: "item-1",
      startDate: new Date(startDate),
      ...(endDate ? { endDate: new Date(endDate) } : {}),
      amount: 9,
    },
    CTX
  );

const audited = (action: string, resourceId: string) =>
  expect(prismaMock.auditLog.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        action,
        resource: "item-period",
        resourceId,
        actorId: "user-1",
      }),
    })
  );

beforeEach(() => {
  resetPrismaMocks();
  prismaMock.auditLog.create.mockResolvedValue({} as any);
});

describe("periodService reads", () => {
  it("listPeriods returns periods ordered by startDate ascending, scoped to the household", async () => {
    periods(p("p1", "2020-01-01", "2023-01-01", 7), p("p2", "2023-01-01", null, 9));
    const result = await periodService.listPeriods(HH, "committed_item", "item-1");
    expect(prismaMock.itemAmountPeriod.findMany).toHaveBeenCalledWith(SCOPE);
    expect(result).toHaveLength(2);
    expect(result[0]?.amount).toBe(7);
  });

  it("getCurrentAmount returns the amount from the current effective period", async () => {
    periods(p("p1", "2020-01-01", "2025-01-01", 7), p("p2", "2025-01-01", null, 9));
    const result = await periodService.getCurrentAmount(
      prismaMock as any,
      HH,
      "committed_item",
      "item-1",
      new Date("2026-04-04")
    );
    expect(prismaMock.itemAmountPeriod.findMany).toHaveBeenCalledWith(SCOPE);
    expect(result).toBe(9);
  });

  it("getCurrentAmount reads through the client it is given, not the global one", async () => {
    const tx = {
      itemAmountPeriod: {
        findMany: mock(() => Promise.resolve([p("p1", "2020-01-01", null, 4)])),
      },
    };
    const result = await periodService.getCurrentAmount(tx as any, HH, "committed_item", "item-1");
    expect(result).toBe(4);
    expect(tx.itemAmountPeriod.findMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.itemAmountPeriod.findMany).not.toHaveBeenCalled();
  });

  it("getCurrentAmount returns 0 when no periods exist", async () => {
    periods();
    expect(
      await periodService.getCurrentAmount(prismaMock as any, HH, "committed_item", "item-1")
    ).toBe(0);
  });

  it.each([
    [8, 9],
    [3, 7],
  ])("getEffectiveAmountForMonth for 2026-%i returns %i", async (month, expected) => {
    periods(p("p1", "2020-01-01", "2026-06-01", 7), p("p2", "2026-06-01", null, 9));
    expect(
      await periodService.getEffectiveAmountForMonth(HH, "committed_item", "item-1", 2026, month)
    ).toBe(expected);
  });

  it("getEffectiveAmountForMonth uses a UTC month boundary so periods starting on the 1st are included", async () => {
    // A non-UTC reference date in a positive-offset TZ would fall short of the boundary.
    periods(p("p1", "2026-06-01T00:00:00.000Z", null, 42));
    expect(
      await periodService.getEffectiveAmountForMonth(HH, "committed_item", "item-1", 2026, 6)
    ).toBe(42);
  });

  it.each([
    ["active", "a period covers today", "2020-01-01", null],
    ["future", "all periods start after today", "2026-07-01", null],
    ["expired", "all periods have ended", "2020-01-01", "2025-12-31"],
  ] as const)("getLifecycleState returns %s when %s", async (expected, _when, start, end) => {
    periods(p("p1", start, end, 10));
    const state = await periodService.getLifecycleState(
      HH,
      "committed_item",
      "item-1",
      new Date("2026-04-04")
    );
    expect(state).toBe(expected);
  });
});

describe("periodService.createPeriod", () => {
  it("creates an audited period with the householdId and closes the adjacent open period", async () => {
    periods(p("p1", "2020-01-01", null, 7));
    prismaMock.itemAmountPeriod.create.mockResolvedValue(p("p2", "2026-10-01", null, 9));
    prismaMock.itemAmountPeriod.update.mockResolvedValue({} as any);

    const result = await create("2026-10-01");

    expect(prismaMock.itemAmountPeriod.findMany).toHaveBeenCalledWith(SCOPE);
    expect(prismaMock.itemAmountPeriod.update).toHaveBeenCalledWith({
      where: { id: "p1" },
      data: { endDate: new Date("2026-10-01") },
    });
    expect(prismaMock.itemAmountPeriod.create).toHaveBeenCalledWith({
      data: {
        householdId: HH,
        itemType: "committed_item" as const,
        itemId: "item-1",
        startDate: new Date("2026-10-01"),
        endDate: null,
        amount: 9,
        dueDate: null,
      },
    });
    expect(result.amount).toBe(9);
    audited("CREATE_ITEM_PERIOD", "p2");
  });

  // #144: a period that already closed before the new start must not be resurrected.
  it("does not resurrect a previous period that closed before the new start", async () => {
    periods(p("p1", "2020-01-01", "2021-01-01", 7));
    prismaMock.itemAmountPeriod.create.mockResolvedValue({ id: "p2", amount: 9 } as any);
    await create("2026-10-01");
    expect(prismaMock.itemAmountPeriod.update).not.toHaveBeenCalled();
    expect(prismaMock.itemAmountPeriod.create).toHaveBeenCalled();
  });

  // #144: explicit endDate validation.
  it.each([
    ["on or before the start date", [], "2026-10-01", "end date must be after"],
    [
      "that overruns the following period",
      [p("p-next", "2027-01-01", null, 5)],
      "2027-06-01",
      "overlaps the following period",
    ],
  ])("rejects an explicit endDate %s", async (_label, existing, endDate, message) => {
    periods(...existing);
    await expect(create("2026-10-01", endDate)).rejects.toThrow(message);
    expect(prismaMock.itemAmountPeriod.create).not.toHaveBeenCalled();
  });

  // #131: a unique-constraint collision surfaces as a 409, never a raw 500.
  it("maps a P2002 unique violation to a ConflictError", async () => {
    periods();
    prismaMock.itemAmountPeriod.create.mockRejectedValue({ code: "P2002" });
    await expect(create("2026-10-01")).rejects.toThrow("already starts on that date");
  });
});

describe("periodService.updatePeriod", () => {
  it("updates an owned period and audits it", async () => {
    const period = p("p1", "2025-01-01", null, 7);
    owned(period);
    prismaMock.itemAmountPeriod.update.mockResolvedValue({ ...period, amount: 11 });

    const result = await periodService.updatePeriod(HH, "p1", { amount: 11 }, CTX);

    expect(prismaMock.itemAmountPeriod.update).toHaveBeenCalledWith({
      where: { id: "p1", householdId: HH },
      data: { amount: 11 },
    });
    expect(result.amount).toBe(11);
    audited("UPDATE_ITEM_PERIOD", "p1");
  });

  // #144: the merged start must stay before the endDate and not cross a neighbour.
  it.each([
    [
      "moved on or after the existing endDate",
      p("p1", "2025-01-01", "2025-06-01", 7),
      [],
      "2025-07-01",
      "end date must be after",
    ],
    [
      "that overlaps the following period",
      p("p1", "2025-01-01", null, 7),
      [p("p1", "2025-01-01", null, 7), p("p3", "2026-01-01", null, 9)],
      "2026-06-01",
      "overlaps the following period",
    ],
  ])("rejects a startDate %s", async (_label, target, all, startDate, message) => {
    owned(target);
    periods(...all);
    await expect(
      periodService.updatePeriod(HH, "p1", { startDate: new Date(startDate) }, CTX)
    ).rejects.toThrow(message);
    expect(prismaMock.itemAmountPeriod.update).not.toHaveBeenCalled();
  });

  // #131: a startDate collision raised by the DB surfaces as a 409.
  it("maps a P2002 unique violation to a ConflictError", async () => {
    owned(p("p1", "2025-01-01", null, 7));
    prismaMock.itemAmountPeriod.update.mockRejectedValue({ code: "P2002" });
    await expect(periodService.updatePeriod(HH, "p1", { amount: 11 }, CTX)).rejects.toThrow(
      "already starts on that date"
    );
  });
});

describe("periodService.deletePeriod", () => {
  it("deletes the period, re-opens the previous one and audits the delete", async () => {
    const rows = [p("p1", "2020-01-01", "2025-01-01", 7), p("p2", "2025-01-01", null, 9)];
    owned(rows[1]!);
    periods(...rows);
    prismaMock.itemAmountPeriod.delete.mockResolvedValue({} as any);
    prismaMock.itemAmountPeriod.update.mockResolvedValue({} as any);

    await periodService.deletePeriod(HH, "p2", CTX);

    expect(prismaMock.itemAmountPeriod.delete).toHaveBeenCalledWith({
      where: { id: "p2", householdId: HH },
    });
    expect(prismaMock.itemAmountPeriod.update).toHaveBeenCalledWith({
      where: { id: "p1" },
      data: { endDate: null },
    });
    audited("DELETE_ITEM_PERIOD", "p2");
  });

  it("returns the deleteItem flag, unaudited, when deleting the last period", async () => {
    // The route deletes the item instead, which is audited separately.
    const period = p("p1", "2020-01-01", null, 7);
    owned(period);
    periods(period);

    expect(await periodService.deletePeriod(HH, "p1", CTX)).toEqual({
      deleteItem: true,
      itemType: "committed_item",
      itemId: "item-1",
    });
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
  });
});

describe("periodService — foreign periods", () => {
  // findFirst is scoped by householdId, so a foreign period resolves to null.
  it.each([
    ["updatePeriod", () => periodService.updatePeriod(HH, "p-foreign", { amount: 1 }, CTX)],
    ["deletePeriod", () => periodService.deletePeriod(HH, "p-foreign", CTX)],
  ])("%s rejects periods that belong to another household", async (_name, call) => {
    owned(null);
    await expect(call()).rejects.toThrow("Period not found");
    expect(prismaMock.itemAmountPeriod.findFirst).toHaveBeenCalledWith({
      where: { id: "p-foreign", householdId: HH },
    });
    expect(prismaMock.itemAmountPeriod.update).not.toHaveBeenCalled();
    expect(prismaMock.itemAmountPeriod.delete).not.toHaveBeenCalled();
  });
});

describe("periodService.setCurrentAmount", () => {
  const now = new Date("2026-06-13");
  const set = (amount: number) =>
    periodService.setCurrentAmount(prismaMock as any, HH, "committed_item", "item-1", amount, now);
  const created = (amount: number, endDate: Date | null) => ({
    data: {
      householdId: HH,
      itemType: "committed_item" as const,
      itemId: "item-1",
      startDate: now,
      endDate,
      amount,
    },
  });

  it("updates the current effective period in place", async () => {
    const period = p("p-cur", "2020-01-01", null, 1000);
    periods(period);
    prismaMock.itemAmountPeriod.update.mockResolvedValue({ ...period, amount: 1500 });

    await set(1500);

    expect(prismaMock.itemAmountPeriod.update).toHaveBeenCalledWith({
      where: { id: "p-cur" },
      data: { amount: 1500 },
    });
    expect(prismaMock.itemAmountPeriod.create).not.toHaveBeenCalled();
  });

  it("creates a period starting now when none is effective", async () => {
    periods();
    prismaMock.itemAmountPeriod.create.mockResolvedValue({} as any);
    await set(250);
    expect(prismaMock.itemAmountPeriod.create).toHaveBeenCalledWith(created(250, null));
  });

  it("closes the previous period and inherits the next period's start when stitching a new one", async () => {
    // Neither covers `now` (2026) → no effective period, must stitch a new one.
    const next = p("p-next", "2030-01-01", null, 300);
    periods(p("p-prev", "2020-01-01", "2021-01-01", 100), next);
    prismaMock.itemAmountPeriod.update.mockResolvedValue({} as any);
    prismaMock.itemAmountPeriod.create.mockResolvedValue({} as any);

    await set(200);

    expect(prismaMock.itemAmountPeriod.update).toHaveBeenCalledWith({
      where: { id: "p-prev" },
      data: { endDate: now },
    });
    expect(prismaMock.itemAmountPeriod.create).toHaveBeenCalledWith(created(200, next.startDate));
  });
});

describe("periodService.syncCurrentDueDate", () => {
  const due = new Date("2026-07-15");
  const sync = () =>
    periodService.syncCurrentDueDate(
      prismaMock as any,
      HH,
      "committed_item",
      "item-1",
      due,
      new Date("2026-06-01")
    );

  it("writes the new date onto the current period when a moved date is in force", async () => {
    periods(
      p("p1", "2025-01-01", "2026-01-01", 10, { dueDate: new Date("2025-02-01") }),
      p("p2", "2026-01-01", null, 10, { dueDate: null })
    );
    prismaMock.itemAmountPeriod.update.mockResolvedValue({} as any);
    await sync();
    expect(prismaMock.itemAmountPeriod.update).toHaveBeenCalledWith({
      where: { id: "p2" },
      data: { dueDate: due },
    });
  });

  it("does nothing when no period has moved the payment date", async () => {
    periods(p("p1", "2025-01-01", null, 10, { dueDate: null }));
    await sync();
    expect(prismaMock.itemAmountPeriod.update).not.toHaveBeenCalled();
  });
});
