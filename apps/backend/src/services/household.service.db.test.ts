import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { prisma } from "../config/database.js";
import { householdService } from "./household.service.js";
import { truncateAllTables } from "../test/helpers/test-db.js";

/**
 * Real-database test: deleting a household must remove every household-scoped
 * row, including tables with no FK to households and tables only reachable via
 * items (amount periods, balances). Seeds once, deletes once, then inspects.
 */
describe("householdService.delete — full data removal", () => {
  const day = new Date("2026-01-01");
  let userId: string;
  let householdId: string;
  let controlId: string;
  let itemIds: string[];
  let assetId: string;
  let accountId: string;

  beforeAll(async () => {
    userId = (
      await prisma.user.create({
        data: { email: "cascade-owner@example.com", passwordHash: "x", name: "Jane Smith" },
      })
    ).id;
    householdId = (await prisma.household.create({ data: { name: "Cascade HH" } })).id;
    await prisma.user.update({ where: { id: userId }, data: { activeHouseholdId: householdId } });
    const member = await prisma.member.create({
      data: { householdId, userId, name: "Jane Smith", role: "owner" },
    });
    await prisma.householdSettings.create({ data: { householdId } });
    await prisma.householdInvite.create({
      data: {
        householdId,
        email: "invitee@example.com",
        tokenHash: "cascade-token",
        expiresAt: new Date(Date.now() + 60_000),
        createdByUserId: userId,
      },
    });

    const sub = (tier: "income" | "committed" | "discretionary", name: string) =>
      prisma.subcategory.create({ data: { householdId, tier, name } });
    const [incomeSub, committedSub, discretionarySub] = await Promise.all([
      sub("income", "Salary"),
      sub("committed", "Housing"),
      sub("discretionary", "Savings"),
    ]);
    accountId = (
      await prisma.account.create({ data: { householdId, name: "ISA", type: "Savings" } })
    ).id;
    await prisma.accountBalance.create({ data: { accountId, value: 1000, date: day } });
    const items = await Promise.all([
      prisma.incomeSource.create({
        data: {
          householdId,
          subcategoryId: incomeSub.id,
          name: "Job",
          frequency: "monthly",
          dueDate: day,
          memberId: member.id,
        },
      }),
      prisma.committedItem.create({
        data: { householdId, subcategoryId: committedSub.id, name: "Rent", dueDate: day },
      }),
      prisma.discretionaryItem.create({
        data: {
          householdId,
          subcategoryId: discretionarySub.id,
          name: "ISA top-up",
          linkedAccountId: accountId,
        },
      }),
    ]);
    itemIds = items.map((i) => i.id);
    const itemTypes = ["income_source", "committed_item", "discretionary_item"] as const;
    await prisma.itemAmountPeriod.createMany({
      data: itemTypes.map((itemType, i) => ({
        householdId,
        itemType,
        itemId: itemIds[i]!,
        startDate: day,
        amount: 100,
      })),
    });

    assetId = (await prisma.asset.create({ data: { householdId, name: "Car", type: "Vehicle" } }))
      .id;
    await prisma.assetBalance.create({ data: { assetId, value: 9000, date: day } });
    await prisma.plannerYearBudget.create({ data: { householdId, year: 2026 } });
    await prisma.giftPlannerSettings.create({ data: { householdId } });
    const giftPerson = await prisma.giftPerson.create({
      data: { householdId, name: "Friend", memberId: member.id },
    });
    const giftEvent = await prisma.giftEvent.create({
      data: { householdId, name: "Birthday", dateType: "personal" },
    });
    await prisma.giftAllocation.create({
      data: {
        householdId,
        giftPersonId: giftPerson.id,
        giftEventId: giftEvent.id,
        year: 2026,
        planned: 50,
      },
    });
    await prisma.giftRolloverDismissal.create({ data: { householdId, userId, year: 2026 } });
    await prisma.snapshot.create({ data: { householdId, name: "baseline", data: {} } });

    // Control household — must be untouched by the deletion
    controlId = (await prisma.household.create({ data: { name: "Control HH" } })).id;
    await prisma.householdSettings.create({ data: { householdId: controlId } });
    await prisma.subcategory.create({
      data: { householdId: controlId, tier: "income", name: "Salary" },
    });
    await prisma.snapshot.create({ data: { householdId: controlId, name: "baseline", data: {} } });

    await householdService.delete(householdId, {
      householdId,
      actorId: userId,
      actorName: "Jane Smith",
    });
  });

  afterAll(truncateAllTables);

  it("removes every household-scoped row, including non-FK and item-scoped tables", async () => {
    const where = { householdId };
    const scopedCounts = await Promise.all([
      prisma.household.count({ where: { id: householdId } }),
      prisma.member.count({ where }),
      prisma.householdInvite.count({ where }),
      prisma.householdSettings.count({ where }),
      prisma.subcategory.count({ where }),
      prisma.incomeSource.count({ where }),
      prisma.committedItem.count({ where }),
      prisma.discretionaryItem.count({ where }),
      prisma.asset.count({ where }),
      prisma.account.count({ where }),
      prisma.plannerYearBudget.count({ where }),
      prisma.giftPlannerSettings.count({ where }),
      prisma.giftPerson.count({ where }),
      prisma.giftEvent.count({ where }),
      prisma.giftAllocation.count({ where }),
      prisma.giftRolloverDismissal.count({ where }),
      prisma.snapshot.count({ where }),
      // Indirectly-scoped rows (no householdId column)
      prisma.itemAmountPeriod.count({ where: { itemId: { in: itemIds } } }),
      prisma.assetBalance.count({ where: { assetId } }),
      prisma.accountBalance.count({ where: { accountId } }),
    ]);
    expect(scopedCounts.every((c) => c === 0)).toBe(true);
  });

  it("leaves other households' data untouched", async () => {
    const where = { householdId: controlId };
    expect(
      await Promise.all([
        prisma.household.count({ where: { id: controlId } }),
        prisma.householdSettings.count({ where }),
        prisma.subcategory.count({ where }),
        prisma.snapshot.count({ where }),
      ])
    ).toEqual([1, 1, 1, 1]);
  });

  it("retains the deletion audit row and clears the user's active household", async () => {
    const auditRow = await prisma.auditLog.findFirst({
      where: { actorId: userId, action: "DELETE_HOUSEHOLD", resourceId: householdId },
    });
    // FK to the deleted household is set null; the row itself survives
    expect(auditRow).not.toBeNull();
    expect(auditRow?.householdId).toBeNull();
    const user = await prisma.user.findUnique({ where: { id: userId } });
    expect(user?.activeHouseholdId).toBeNull();
  });
});
