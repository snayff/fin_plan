import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { prisma } from "../config/database.js";
import { createTestHousehold } from "../test/helpers/test-db.js";
import { giftsService } from "./gifts.service.js";

// Runs against the real database: the bulk save is one INSERT ... ON CONFLICT
// statement, which a mocked Prisma client cannot check.
describe("giftsService.bulkUpsertAllocations (database)", () => {
  let householdId: string;
  let personId: string;
  let eventId: string;
  const year = new Date().getFullYear();

  beforeEach(async () => {
    householdId = (await createTestHousehold()).id;
    personId = (await prisma.giftPerson.create({ data: { householdId, name: "Mum" } })).id;
    eventId = (
      await prisma.giftEvent.create({
        data: { householdId, name: "Birthday", dateType: "personal" },
      })
    ).id;
  });

  afterEach(async () => {
    await prisma.auditLog.deleteMany({ where: { householdId } });
    await prisma.household.delete({ where: { id: householdId } });
  });

  const ctx = () => ({ householdId, actorId: "test-actor", actorName: "Tester" });

  it("creates new allocations and updates existing ones in one save", async () => {
    const existing = await prisma.giftAllocation.create({
      data: { householdId, giftPersonId: personId, giftEventId: eventId, year, planned: 10 },
    });

    const result = await giftsService.bulkUpsertAllocations(
      householdId,
      {
        cells: [
          { personId, eventId, year, planned: 25 },
          { personId, eventId, year: year + 1, planned: 40 },
        ],
      },
      ctx()
    );

    expect(result).toEqual({ count: 2 });
    const rows = await prisma.giftAllocation.findMany({
      where: { householdId },
      orderBy: { year: "asc" },
    });
    expect(rows).toEqual([
      expect.objectContaining({ id: existing.id, year, planned: 25, status: "planned" }),
      expect.objectContaining({ year: year + 1, planned: 40, status: "planned", spent: null }),
    ]);
    expect(rows[0]!.updatedAt.getTime()).toBeGreaterThan(existing.updatedAt.getTime());

    const audit = await prisma.auditLog.findMany({ where: { householdId } });
    expect(audit).toEqual([
      expect.objectContaining({
        action: "UPSERT_GIFT_ALLOCATIONS",
        changes: [
          { field: "created", after: 1 },
          { field: "updated", after: 1 },
        ],
      }),
    ]);
  });

  it("creates the gift person behind a household member in the same save", async () => {
    const member = await prisma.member.create({ data: { householdId, name: "Jane Smith" } });

    await giftsService.bulkUpsertAllocations(
      householdId,
      { cells: [{ personId: `member:${member.id}`, eventId, year, planned: 15 }] },
      ctx()
    );

    const person = await prisma.giftPerson.findFirstOrThrow({
      where: { householdId, memberId: member.id },
    });
    const allocation = await prisma.giftAllocation.findFirstOrThrow({ where: { householdId } });
    expect(allocation).toMatchObject({ giftPersonId: person.id, planned: 15 });
  });
});
