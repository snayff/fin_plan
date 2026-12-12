import { describe, it, expect, beforeEach, mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));

const periodServiceMock = {
  listPeriods: mock(async () => [] as unknown[]),
  createPeriod: mock(async () => ({ id: "p-new" })),
  updatePeriod: mock(async () => ({ id: "p-1" })),
  deletePeriod: mock(
    async (): Promise<{ deleteItem: boolean; itemType?: string; itemId?: string } | void> =>
      undefined
  ),
};
mock.module("./period.service.js", () => ({
  periodService: periodServiceMock,
  computeLifecycleState: () => "active",
  findEffectivePeriod: () => null,
}));

const { waterfallService } = await import("./waterfall.service.js");

const ctx = { householdId: "hh-1", actorId: "user-1", actorName: "Test" };

beforeEach(() => {
  resetPrismaMocks();
  for (const fn of Object.values(periodServiceMock)) fn.mockClear();
  prismaMock.auditLog.create.mockResolvedValue({} as any);
});

describe("waterfallService period operations check item ownership", () => {
  it("lists periods for an owned item, narrowing the item type", async () => {
    prismaMock.incomeSource.findUnique.mockResolvedValue({
      id: "inc-1",
      householdId: "hh-1",
    } as any);
    await waterfallService.listItemPeriods("hh-1", "income_source", "inc-1");
    expect(periodServiceMock.listPeriods).toHaveBeenCalledWith("hh-1", "income_source", "inc-1");
  });

  it("gives 404 for another household's item and never lists", async () => {
    prismaMock.committedItem.findUnique.mockResolvedValue({
      id: "ci-1",
      householdId: "hh-2",
    } as any);
    await expect(
      waterfallService.listItemPeriods("hh-1", "committed_item", "ci-1")
    ).rejects.toThrow("Committed item not found");
    expect(periodServiceMock.listPeriods).not.toHaveBeenCalled();
  });

  it("gives 404 for an unknown item type", async () => {
    await expect(waterfallService.listItemPeriods("hh-1", "bogus", "x")).rejects.toThrow(
      "Unknown item type"
    );
  });

  it("creates a period only for an owned item", async () => {
    prismaMock.discretionaryItem.findUnique.mockResolvedValue({
      id: "di-1",
      householdId: "hh-2",
    } as any);
    await expect(
      waterfallService.createItemPeriod(
        "hh-1",
        { itemType: "discretionary_item", itemId: "di-1", startDate: new Date(), amount: 5 },
        ctx
      )
    ).rejects.toThrow("Discretionary item not found");
    expect(periodServiceMock.createPeriod).not.toHaveBeenCalled();
  });

  it("gives 404 when updating another household's period", async () => {
    prismaMock.itemAmountPeriod.findUnique.mockResolvedValue({
      id: "p-1",
      householdId: "hh-2",
      itemType: "income_source",
      itemId: "inc-1",
    } as any);
    await expect(
      waterfallService.updateItemPeriod("hh-1", "p-1", { amount: 10 }, ctx)
    ).rejects.toThrow("Period not found");
    expect(periodServiceMock.updatePeriod).not.toHaveBeenCalled();
  });

  it("deletes the item when its last period is deleted", async () => {
    prismaMock.itemAmountPeriod.findUnique.mockResolvedValue({
      id: "p-1",
      householdId: "hh-1",
      itemType: "committed_item",
      itemId: "ci-1",
    } as any);
    prismaMock.committedItem.findUnique.mockResolvedValue({
      id: "ci-1",
      householdId: "hh-1",
    } as any);
    periodServiceMock.deletePeriod.mockResolvedValueOnce({
      deleteItem: true,
      itemType: "committed_item",
      itemId: "ci-1",
    });

    await waterfallService.deleteItemPeriod("hh-1", "p-1", ctx);

    expect(periodServiceMock.deletePeriod).toHaveBeenCalledWith("hh-1", "p-1", ctx);
    expect(prismaMock.committedItem.delete).toHaveBeenCalledWith({ where: { id: "ci-1" } });
  });

  it("leaves the item alone when other periods remain", async () => {
    prismaMock.itemAmountPeriod.findUnique.mockResolvedValue({
      id: "p-1",
      householdId: "hh-1",
      itemType: "committed_item",
      itemId: "ci-1",
    } as any);
    prismaMock.committedItem.findUnique.mockResolvedValue({
      id: "ci-1",
      householdId: "hh-1",
    } as any);

    await waterfallService.deleteItemPeriod("hh-1", "p-1", ctx);

    expect(prismaMock.committedItem.delete).not.toHaveBeenCalled();
  });
});
