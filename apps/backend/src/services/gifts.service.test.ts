import { describe, it, expect, beforeEach, mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));

const { giftsService } = await import("./gifts.service.js");

// Branches only a mocked client can reach. Behaviour against real data is in
// gifts.service.db.test.ts.

const YEAR = new Date().getFullYear();
const CTX = { householdId: "hh-1", actorId: "user-1", actorName: "Jane Smith" };

beforeEach(() => {
  resetPrismaMocks();
  prismaMock.auditLog.create.mockResolvedValue({});
});

describe("giftsService.runRolloverIfNeeded", () => {
  beforeEach(() => {
    prismaMock.plannerYearBudget.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ giftBudget: 700 });
    prismaMock.giftAllocation.findMany.mockResolvedValue([
      {
        giftPersonId: "p1",
        giftEventId: "e1",
        planned: 25,
        notes: null,
        dateMonth: null,
        dateDay: null,
      },
    ]);
    prismaMock.giftPlannerSettings.findUnique.mockResolvedValue({
      mode: "independent",
      syncedDiscretionaryItemId: null,
    });
  });

  // #133: budget + allocations + period share one transaction, so an
  // allocations failure mid-rollover rolls back the new-year budget too.
  it("propagates an allocations failure (budget + allocations are atomic)", async () => {
    prismaMock.giftAllocation.createMany.mockRejectedValue(new Error("allocations insert failed"));
    await expect(giftsService.runRolloverIfNeeded("hh-1", YEAR)).rejects.toThrow(
      "allocations insert failed"
    );
  });

  // #133: a concurrent rollover that already inserted this year's budget races
  // to P2002 — that is benign, not a 500.
  it("treats a P2002 year-budget collision as benign and returns false", async () => {
    prismaMock.plannerYearBudget.create.mockRejectedValue({ code: "P2002" });
    expect(await giftsService.runRolloverIfNeeded("hh-1", YEAR)).toBe(false);
  });
});

describe("giftsService.bulkUpsertAllocations", () => {
  it("writes every cell in one statement, not one upsert each", async () => {
    prismaMock.giftPerson.findMany.mockResolvedValue([
      { id: "p1", householdId: "hh-1" },
      { id: "p2", householdId: "hh-1" },
    ]);
    prismaMock.giftEvent.findMany.mockResolvedValue([{ id: "e1", householdId: "hh-1" }]);
    prismaMock.giftAllocation.findMany.mockResolvedValue([]);

    await giftsService.bulkUpsertAllocations(
      "hh-1",
      {
        cells: [
          { personId: "p1", eventId: "e1", year: YEAR, planned: 25 },
          { personId: "p2", eventId: "e1", year: YEAR, planned: 30 },
        ],
      },
      CTX
    );

    expect(prismaMock.giftAllocation.upsert).not.toHaveBeenCalled();
    expect(prismaMock.$executeRaw).toHaveBeenCalledTimes(1);
  });
});
