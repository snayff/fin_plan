import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { prisma } from "../config/database.js";
import { createTestHousehold } from "../test/helpers/test-db.js";
import { subcategoryService } from "./subcategory.service.js";

// Runs against the real database. The item → subcategory foreign key is
// ON DELETE RESTRICT, which a mocked Prisma client cannot reproduce: the
// original reset deleted every subcategory while items still pointed at them.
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

function sub(tier: "income" | "committed" | "discretionary", name: string) {
  return prisma.subcategory.findFirstOrThrow({ where: { householdId, tier, name } });
}
function custom(tier: "committed" | "discretionary", name: string, sortOrder = 9) {
  return prisma.subcategory.create({
    data: { householdId, tier, name, sortOrder, isDefault: false },
  });
}
const names = async (tier: "income" | "committed" | "discretionary") =>
  (
    await prisma.subcategory.findMany({
      where: { householdId, tier },
      orderBy: { sortOrder: "asc" },
    })
  ).map((s) => s.name);
const audits = () => prisma.auditLog.findMany({ where: { householdId } });

describe("subcategoryService.batchSave", () => {
  it("renames, creates, deletes and reassigns in one audited save", async () => {
    const salary = await sub("income", "Salary");
    const dividends = await sub("income", "Dividends");
    const other = await sub("income", "Other");
    await prisma.incomeSource.create({
      data: {
        householdId,
        subcategoryId: dividends.id,
        name: "Shares",
        frequency: "monthly",
        dueDate: new Date(),
      },
    });

    const saved = await subcategoryService.batchSave(
      householdId,
      "income",
      {
        subcategories: [
          { id: salary.id, name: "Employment", sortOrder: 0 },
          { name: "Freelance", sortOrder: 1 },
          { id: other.id, name: "Other", sortOrder: 2 },
        ],
        reassignments: [{ fromSubcategoryId: dividends.id, toSubcategoryId: salary.id }],
      },
      ctx()
    );

    expect(saved.map((s) => s.name)).toEqual(["Employment", "Freelance", "Other"]);
    expect(saved[1]).toMatchObject({ isDefault: false, isLocked: false });
    const shares = await prisma.incomeSource.findFirstOrThrow({ where: { householdId } });
    expect(shares.subcategoryId).toBe(salary.id);
    expect(await audits()).toEqual([
      expect.objectContaining({
        action: "UPDATE_SUBCATEGORIES",
        resource: "subcategory",
        resourceId: "income",
        actorId: "test-actor",
        changes: [
          {
            field: "subcategories",
            before: ["Salary", "Dividends", "Other"],
            after: ["Employment", "Freelance", "Other"],
          },
          { field: "reassignedSubcategories", after: 1 },
        ],
      }),
    ]);
  });
});

describe("subcategoryService.create", () => {
  it("trims the name, sorts it after the tier's last row, and audits it", async () => {
    const created = await subcategoryService.create(
      householdId,
      "discretionary",
      "  Travel  ",
      ctx()
    );
    expect(created).toMatchObject({ name: "Travel", sortOrder: 6, isDefault: false });
    expect(await audits()).toEqual([
      expect.objectContaining({ action: "CREATE_SUBCATEGORY", resourceId: created.id }),
    ]);
  });

  it("starts at sortOrder 0 in an empty tier", async () => {
    await prisma.subcategory.deleteMany({ where: { householdId, tier: "income" } });
    const created = await subcategoryService.create(householdId, "income", "Bonus", ctx());
    expect(created.sortOrder).toBe(0);
  });

  it.each([
    ["the tier already has 7 subcategories", "committed", "Eighth", "ValidationError"],
    ["the name already exists (P2002)", "income", "Salary", "ConflictError"],
  ] as const)("rejects when %s", async (_label, tier, name, error) => {
    await expect(subcategoryService.create(householdId, tier, name, ctx())).rejects.toMatchObject({
      name: error,
    });
    expect(await audits()).toEqual([]);
  });
});

describe("subcategoryService.resetToDefaults", () => {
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

    expect(await prisma.subcategory.count({ where: { householdId } })).toBe(16);
    // Items stay on the same default subcategory.
    const income = await prisma.incomeSource.findFirstOrThrow({ where: { householdId } });
    expect(income.subcategoryId).toBe(salary.id);
    expect(await audits()).toEqual([
      expect.objectContaining({
        action: "RESET_SUBCATEGORIES",
        resource: "subcategory",
        resourceId: householdId,
        actorId: "test-actor",
      }),
    ]);
  });

  it("moves items off a custom subcategory onto the chosen default, then removes it", async () => {
    const holidays = await custom("discretionary", "Holidays");
    await prisma.discretionaryItem.create({
      data: { householdId, subcategoryId: holidays.id, name: "Summer trip" },
    });
    const fun = await sub("discretionary", "Fun");
    // A renamed default sorts out of place; the reset puts it back.
    await prisma.subcategory.update({ where: { id: fun.id }, data: { sortOrder: 7 } });

    await subcategoryService.resetToDefaults(
      householdId,
      { reassignments: [{ fromSubcategoryId: holidays.id, toSubcategoryId: fun.id }] },
      ctx()
    );

    const item = await prisma.discretionaryItem.findFirstOrThrow({ where: { householdId } });
    expect(item.subcategoryId).toBe(fun.id);
    expect(await prisma.subcategory.findUnique({ where: { id: holidays.id } })).toBeNull();
    expect(await names("discretionary")).toEqual([
      "Food",
      "Fun",
      "Clothes",
      "Gifts",
      "Savings",
      "Other",
    ]);
    const [audit] = await audits();
    expect((audit!.changes as unknown[])[1]).toEqual({
      field: "reassignedSubcategories",
      after: 1,
    });
  });

  it("recreates a default that was deleted and keeps planner state on existing rows", async () => {
    await prisma.subcategory.delete({ where: { id: (await sub("discretionary", "Clothes")).id } });
    const gifts = await sub("discretionary", "Gifts");
    await prisma.subcategory.update({ where: { id: gifts.id }, data: { lockedByPlanner: true } });

    await subcategoryService.resetToDefaults(householdId, { reassignments: [] }, ctx());

    expect(await sub("discretionary", "Clothes")).toBeTruthy();
    const giftsAfter = await prisma.subcategory.findUniqueOrThrow({ where: { id: gifts.id } });
    expect(giftsAfter.lockedByPlanner).toBe(true);
  });

  it("rejects, and changes nothing, when a custom subcategory with items is not reassigned", async () => {
    const pets = await custom("committed", "Pets");
    await prisma.committedItem.create({
      data: { householdId, subcategoryId: pets.id, name: "Vet plan", dueDate: new Date() },
    });

    await expect(
      subcategoryService.resetToDefaults(householdId, { reassignments: [] }, ctx())
    ).rejects.toThrow(/still hold items/);
    expect(await prisma.subcategory.findUnique({ where: { id: pets.id } })).not.toBeNull();
  });

  it.each([
    ["onto a custom subcategory the reset would remove", "custom", /not a default/],
    ["from a subcategory outside the household", "foreign", /not found in household/],
  ])("rejects a reassignment %s", async (_label, kind, error) => {
    const pets = await custom("committed", "Pets");
    const hobbies = await custom("committed", "Hobbies", 10);
    await prisma.committedItem.create({
      data: { householdId, subcategoryId: pets.id, name: "Vet plan", dueDate: new Date() },
    });
    const reassignment =
      kind === "custom"
        ? { fromSubcategoryId: pets.id, toSubcategoryId: hobbies.id }
        : { fromSubcategoryId: "sub-foreign", toSubcategoryId: pets.id };

    await expect(
      subcategoryService.resetToDefaults(householdId, { reassignments: [reassignment] }, ctx())
    ).rejects.toThrow(error);
    const item = await prisma.committedItem.findFirstOrThrow({ where: { householdId } });
    expect(item.subcategoryId).toBe(pets.id);
  });
});
