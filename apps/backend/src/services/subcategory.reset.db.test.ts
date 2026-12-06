import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { prisma } from "../config/database.js";
import { createTestHousehold } from "../test/helpers/test-db.js";
import { subcategoryService } from "./subcategory.service.js";

// Runs against the real database. The item → subcategory foreign key is
// ON DELETE RESTRICT, which a mocked Prisma client cannot reproduce: the
// original reset deleted every subcategory while items still pointed at them.
describe("subcategoryService.resetToDefaults (database)", () => {
  let householdId: string;

  beforeEach(async () => {
    householdId = (await createTestHousehold()).id;
    await subcategoryService.seedDefaults(householdId);
  });

  afterEach(async () => {
    // Items and subcategories cascade from the household; audit rows do not.
    await prisma.auditLog.deleteMany({ where: { householdId } });
    await prisma.household.delete({ where: { id: householdId } });
  });

  const ctx = () => ({ householdId, actorId: "test-actor", actorName: "Tester" });

  async function sub(tier: "income" | "committed" | "discretionary", name: string) {
    return prisma.subcategory.findFirstOrThrow({ where: { householdId, tier, name } });
  }

  it("resets a household whose default subcategories hold items", async () => {
    const salary = await sub("income", "Salary");
    const housing = await sub("committed", "Housing");
    const food = await sub("discretionary", "Food");
    await prisma.incomeSource.create({
      data: {
        householdId,
        subcategoryId: salary.id,
        name: "Pay",
        frequency: "monthly",
        dueDate: new Date(),
      },
    });
    await prisma.committedItem.create({
      data: { householdId, subcategoryId: housing.id, name: "Rent", dueDate: new Date() },
    });
    await prisma.discretionaryItem.create({
      data: { householdId, subcategoryId: food.id, name: "Groceries" },
    });

    await subcategoryService.resetToDefaults(householdId, { reassignments: [] }, ctx());

    const subs = await prisma.subcategory.findMany({ where: { householdId } });
    expect(subs).toHaveLength(16);
    // Items stay on the same default subcategory.
    const income = await prisma.incomeSource.findFirstOrThrow({ where: { householdId } });
    expect(income.subcategoryId).toBe(salary.id);

    const audit = await prisma.auditLog.findMany({ where: { householdId } });
    expect(audit).toEqual([
      expect.objectContaining({
        action: "RESET_SUBCATEGORIES",
        resource: "subcategory",
        resourceId: householdId,
        actorId: "test-actor",
      }),
    ]);
  });

  it("moves items off a custom subcategory onto the chosen default, then removes it", async () => {
    const custom = await prisma.subcategory.create({
      data: {
        householdId,
        tier: "discretionary",
        name: "Holidays",
        sortOrder: 9,
        isDefault: false,
      },
    });
    await prisma.discretionaryItem.create({
      data: { householdId, subcategoryId: custom.id, name: "Summer trip" },
    });
    const fun = await sub("discretionary", "Fun");
    // A renamed default sorts out of place; the reset puts it back.
    await prisma.subcategory.update({ where: { id: fun.id }, data: { sortOrder: 7 } });

    await subcategoryService.resetToDefaults(
      householdId,
      {
        reassignments: [{ fromSubcategoryId: custom.id, toSubcategoryId: fun.id }],
      },
      ctx()
    );

    const item = await prisma.discretionaryItem.findFirstOrThrow({ where: { householdId } });
    expect(item.subcategoryId).toBe(fun.id);
    expect(await prisma.subcategory.findUnique({ where: { id: custom.id } })).toBeNull();
    const restoredFun = await prisma.subcategory.findUniqueOrThrow({ where: { id: fun.id } });
    expect(restoredFun.sortOrder).toBe(1);
    const names = (
      await prisma.subcategory.findMany({
        where: { householdId, tier: "discretionary" },
        orderBy: { sortOrder: "asc" },
      })
    ).map((s) => s.name);
    expect(names).toEqual(["Food", "Fun", "Clothes", "Gifts", "Savings", "Other"]);
  });

  it("recreates a default that was deleted and keeps planner state on existing rows", async () => {
    const clothes = await sub("discretionary", "Clothes");
    await prisma.subcategory.delete({ where: { id: clothes.id } });
    const gifts = await sub("discretionary", "Gifts");
    await prisma.subcategory.update({ where: { id: gifts.id }, data: { lockedByPlanner: true } });

    await subcategoryService.resetToDefaults(householdId, { reassignments: [] }, ctx());

    expect(await sub("discretionary", "Clothes")).toBeTruthy();
    const giftsAfter = await prisma.subcategory.findUniqueOrThrow({ where: { id: gifts.id } });
    expect(giftsAfter.lockedByPlanner).toBe(true);
  });

  it("rejects, and changes nothing, when a custom subcategory with items is not reassigned", async () => {
    const custom = await prisma.subcategory.create({
      data: { householdId, tier: "committed", name: "Pets", sortOrder: 9, isDefault: false },
    });
    await prisma.committedItem.create({
      data: { householdId, subcategoryId: custom.id, name: "Vet plan", dueDate: new Date() },
    });

    await expect(
      subcategoryService.resetToDefaults(householdId, { reassignments: [] }, ctx())
    ).rejects.toThrow(/still hold items/);
    expect(await prisma.subcategory.findUnique({ where: { id: custom.id } })).not.toBeNull();
  });

  it("rejects a reassignment onto a custom subcategory the reset would remove", async () => {
    const a = await prisma.subcategory.create({
      data: { householdId, tier: "committed", name: "Pets", sortOrder: 9, isDefault: false },
    });
    const b = await prisma.subcategory.create({
      data: { householdId, tier: "committed", name: "Hobbies", sortOrder: 10, isDefault: false },
    });
    await prisma.committedItem.create({
      data: { householdId, subcategoryId: a.id, name: "Vet plan", dueDate: new Date() },
    });

    await expect(
      subcategoryService.resetToDefaults(
        householdId,
        {
          reassignments: [{ fromSubcategoryId: a.id, toSubcategoryId: b.id }],
        },
        ctx()
      )
    ).rejects.toThrow(/not a default/);
    const item = await prisma.committedItem.findFirstOrThrow({ where: { householdId } });
    expect(item.subcategoryId).toBe(a.id);
  });
});
