import { describe, it, expect } from "bun:test";
import { householdExportSchema, householdImportSchema } from "./export-import.schemas";

describe("householdExportSchema", () => {
  it("accepts a minimal valid export", () => {
    const result = householdExportSchema.safeParse({
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      household: { name: "Test Household" },
      settings: {},
      members: [],
      subcategories: [],
      incomeSources: [],
      committedItems: [],
      discretionaryItems: [],
      itemAmountPeriods: [],
      assets: [],
      accounts: [],
      plannerYearBudgets: [],
      gifts: {
        settings: { mode: "synced", syncedDiscretionaryItemId: null },
        people: [],
        events: [],
        allocations: [],
      },
    });
    expect(result.success).toBe(true);
  });

  it("strips the waterfallHistory section older exports carry", () => {
    const result = householdExportSchema.safeParse({
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      household: { name: "Test" },
      settings: {},
      members: [],
      subcategories: [],
      incomeSources: [],
      committedItems: [],
      discretionaryItems: [],
      itemAmountPeriods: [],
      waterfallHistory: [
        {
          itemType: "committed_item",
          itemName: "Rent",
          value: 900,
          recordedAt: "2025-01-01T00:00:00.000Z",
        },
      ],
      assets: [],
      accounts: [],
      plannerYearBudgets: [],
      gifts: {
        settings: { mode: "synced", syncedDiscretionaryItemId: null },
        people: [],
        events: [],
        allocations: [],
      },
    });
    expect(result.success).toBe(true);
    expect(result.success && "waterfallHistory" in result.data).toBe(false);
  });

  it("rejects schemaVersion > 3", () => {
    const result = householdExportSchema.safeParse({
      schemaVersion: 4,
      exportedAt: new Date().toISOString(),
      household: { name: "Test" },
      settings: {},
      members: [],
      subcategories: [],
      incomeSources: [],
      committedItems: [],
      discretionaryItems: [],
      itemAmountPeriods: [],
      assets: [],
      accounts: [],
      plannerYearBudgets: [],
      gifts: {
        settings: { mode: "synced", syncedDiscretionaryItemId: null },
        people: [],
        events: [],
        allocations: [],
      },
    });
    expect(result.success).toBe(false);
  });

  it("accepts a gift section with populated data", () => {
    const result = householdExportSchema.safeParse({
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      household: { name: "Test" },
      settings: {},
      members: [],
      subcategories: [],
      incomeSources: [],
      committedItems: [],
      discretionaryItems: [],
      itemAmountPeriods: [],
      assets: [],
      accounts: [],
      plannerYearBudgets: [],
      gifts: {
        settings: { mode: "independent", syncedDiscretionaryItemId: null },
        people: [{ name: "Mum", notes: "Likes flowers", sortOrder: 0, isHouseholdMember: false }],
        events: [
          {
            name: "Birthday",
            dateType: "personal",
            dateMonth: 8,
            dateDay: 20,
            isLocked: false,
            sortOrder: 0,
          },
        ],
        allocations: [
          {
            personName: "Mum",
            eventName: "Birthday",
            year: 2026,
            planned: 50,
            spent: null,
            status: "planned",
            notes: null,
            dateMonth: 8,
            dateDay: 20,
          },
        ],
      },
    });
    expect(result.success).toBe(true);
  });
});

/** An export envelope at `schemaVersion` with the given income sources. */
function envelope(schemaVersion: number, incomeSources: unknown[]) {
  return {
    schemaVersion,
    exportedAt: "2026-01-01T00:00:00.000Z",
    household: { name: "Test" },
    settings: {},
    members: [],
    subcategories: [],
    incomeSources,
    committedItems: [
      {
        subcategoryName: "Bills",
        name: "Insurance",
        spendType: "yearly",
        dueDate: "2026-03-01",
        sortOrder: 0,
        lastReviewedAt: "2026-01-01T00:00:00.000Z",
        periods: [],
      },
    ],
    discretionaryItems: [],
    itemAmountPeriods: [],
    assets: [],
    accounts: [],
    plannerYearBudgets: [],
    gifts: {
      settings: { mode: "synced", syncedDiscretionaryItemId: null },
      people: [],
      events: [],
      allocations: [],
    },
  };
}

function incomeSource(name: string, frequency: string) {
  return {
    subcategoryName: "Salary",
    name,
    frequency,
    incomeType: "salary",
    dueDate: "2026-01-25",
    sortOrder: 0,
    lastReviewedAt: "2026-01-01T00:00:00.000Z",
    periods: [],
  };
}

describe("householdImportSchema", () => {
  it("upgrades a version 2 file: 'annual' income becomes 'yearly', nothing else changes", () => {
    const result = householdImportSchema.parse(
      envelope(2, [incomeSource("Bonus", "annual"), incomeSource("Pay", "monthly")])
    );
    expect(result.schemaVersion).toBe(3);
    expect(result.incomeSources.map((s) => [s.name, s.frequency])).toEqual([
      ["Bonus", "yearly"],
      ["Pay", "monthly"],
    ]);
    expect(result.committedItems[0]!.spendType).toBe("yearly");
  });

  it("reads a version 3 file as it is", () => {
    const result = householdImportSchema.parse(envelope(3, [incomeSource("Bonus", "yearly")]));
    expect(result.incomeSources[0]!.frequency).toBe("yearly");
  });

  it("rejects 'annual' in a version 3 file", () => {
    const result = householdImportSchema.safeParse(envelope(3, [incomeSource("Bonus", "annual")]));
    expect(result.success).toBe(false);
  });

  it("rejects versions it does not support", () => {
    expect(householdImportSchema.safeParse(envelope(1, [])).success).toBe(false);
    expect(householdImportSchema.safeParse(envelope(4, [])).success).toBe(false);
  });

  it("does not change the object it was given", () => {
    const input = envelope(2, [incomeSource("Bonus", "annual")]);
    householdImportSchema.parse(input);
    expect(input.schemaVersion).toBe(2);
    expect((input.incomeSources[0] as { frequency: string }).frequency).toBe("annual");
  });
});
