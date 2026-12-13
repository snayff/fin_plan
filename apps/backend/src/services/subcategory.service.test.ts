import { describe, it, expect, beforeEach, mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));

const { subcategoryService } = await import("./subcategory.service.js");

// Validation and failure paths. Saves, creates and resets run against the real
// database in subcategory.service.db.test.ts.

const CTX = { householdId: "hh-1", actorId: "u-1", actorName: "Alice" };

const row = (id: string, name: string, sortOrder: number, extra: object = {}) => ({
  id,
  householdId: "hh-1",
  tier: "income",
  name,
  sortOrder,
  isLocked: false,
  isDefault: true,
  ...extra,
});

beforeEach(() => {
  resetPrismaMocks();
  prismaMock.auditLog.create.mockResolvedValue({} as any);
});

describe("subcategoryService defaults", () => {
  it("seedDefaults creates every tier's defaults in one call, Gifts and Savings locked", async () => {
    await subcategoryService.seedDefaults("hh-1");

    expect(prismaMock.subcategory.createMany).toHaveBeenCalledTimes(1);
    const data = (prismaMock.subcategory.createMany.mock.calls[0]![0] as any).data as Array<
      ReturnType<typeof row>
    >;
    const tier = (t: string) => data.filter((r) => r.tier === t);
    expect(tier("income").map((r) => [r.name, r.sortOrder])).toEqual([
      ["Salary", 0],
      ["Dividends", 1],
      ["Other", 2],
    ]);
    expect(tier("committed")).toHaveLength(7);
    expect(
      tier("discretionary")
        .filter((r) => r.isLocked)
        .map((r) => r.name)
    ).toEqual(["Gifts", "Savings"]);
    expect(subcategoryService.getDefaults().discretionary).toHaveLength(6);
  });

  it.each([
    [0, 1],
    [12, 0],
  ])("ensureSubcategories with %i existing rows seeds %i times", async (count, seeds) => {
    prismaMock.subcategory.count.mockResolvedValue(count);
    await subcategoryService.ensureSubcategories("hh-1");
    expect(prismaMock.subcategory.createMany).toHaveBeenCalledTimes(seeds);
  });

  it("listForTier seeds a new household, then lists the tier in sort order", async () => {
    prismaMock.subcategory.count.mockResolvedValue(0);
    prismaMock.subcategory.findMany.mockResolvedValue([row("sub-1", "Salary", 0)] as any);

    const result = await subcategoryService.listForTier("hh-1", "income");

    expect(prismaMock.subcategory.createMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.subcategory.findMany).toHaveBeenCalledWith({
      where: { householdId: "hh-1", tier: "income" },
      orderBy: { sortOrder: "asc" },
    });
    expect(result).toHaveLength(1);
  });
});

describe("subcategoryService lookups", () => {
  it.each([
    [{ id: "sub-1" }, "sub-1"],
    [null, null],
  ])("getSubcategoryIdByName returns the id or null", async (found, expected) => {
    prismaMock.subcategory.findFirst.mockResolvedValue(found as any);
    expect(await subcategoryService.getSubcategoryIdByName("hh-1", "income", "Salary")).toBe(
      expected
    );
  });

  it("getDefaultSubcategoryId returns the tier's 'Other', or throws when it is missing", async () => {
    prismaMock.subcategory.findFirst.mockResolvedValueOnce({ id: "sub-other" } as any);
    expect(await subcategoryService.getDefaultSubcategoryId("hh-1", "committed")).toBe("sub-other");
    expect(prismaMock.subcategory.findFirst).toHaveBeenCalledWith({
      where: { householdId: "hh-1", tier: "committed", name: "Other" },
    });

    prismaMock.subcategory.findFirst.mockResolvedValueOnce(null);
    await expect(subcategoryService.getDefaultSubcategoryId("hh-1", "committed")).rejects.toThrow(
      "Default subcategory not found"
    );
  });

  it.each([
    ["income", "incomeSource"],
    ["committed", "committedItem"],
    ["discretionary", "discretionaryItem"],
  ] as const)("getItemCounts counts %s items per subcategory", async (tier, model) => {
    prismaMock[model].groupBy.mockResolvedValue([
      { subcategoryId: "sub-a", _count: { id: 3 } },
      { subcategoryId: null, _count: { id: 9 } },
    ] as any);

    expect(await subcategoryService.getItemCounts("hh-1", tier)).toEqual({ "sub-a": 3 });
    expect(prismaMock[model].groupBy).toHaveBeenCalledWith({
      by: ["subcategoryId"],
      where: { householdId: "hh-1" },
      _count: { id: true },
    });
  });
});

describe("subcategoryService.batchSave validation", () => {
  const incomeRows = [row("sub-1", "Salary", 0), row("sub-other", "Other", 1)];
  const discRows = [
    row("sub-gifts", "Gifts", 0, { tier: "discretionary", isLocked: true }),
    row("sub-other", "Other", 1, { tier: "discretionary" }),
  ];
  const keep = [
    { id: "sub-1", name: "Salary", sortOrder: 0 },
    { id: "sub-other", name: "Other", sortOrder: 1 },
  ];

  it.each([
    [
      "more than 7 subcategories",
      incomeRows,
      Array.from({ length: 8 }, (_, i) => ({ name: i === 7 ? "Other" : `Cat ${i}`, sortOrder: i })),
      [],
      "7",
    ],
    ["'Other' missing", incomeRows, [keep[0]!], [], "Other"],
    [
      "'Other' not last",
      incomeRows,
      [
        { id: "sub-other", name: "Other", sortOrder: 0 },
        { id: "sub-1", name: "Salary", sortOrder: 1 },
      ],
      [],
      "last",
    ],
    [
      "a new subcategory named 'other'",
      incomeRows,
      [
        { name: "other", sortOrder: 0 },
        { ...keep[1]!, sortOrder: 1 },
      ],
      [],
      "reserved",
    ],
    [
      "duplicate names (case-insensitive)",
      incomeRows,
      [
        { ...keep[0]!, name: "salary" },
        { name: "Salary", sortOrder: 1 },
        { ...keep[1]!, sortOrder: 2 },
      ],
      [],
      "unique",
    ],
    [
      "a renamed locked subcategory",
      discRows,
      [
        { id: "sub-gifts", name: "Presents", sortOrder: 0 },
        { id: "sub-other", name: "Other", sortOrder: 1 },
      ],
      [],
      "locked",
    ],
    [
      "a removed locked subcategory",
      discRows,
      [{ id: "sub-other", name: "Other", sortOrder: 0 }],
      [{ fromSubcategoryId: "sub-gifts", toSubcategoryId: "sub-other" }],
      "locked",
    ],
    [
      "a reassignment source outside the household",
      incomeRows,
      keep,
      [{ fromSubcategoryId: "sub-foreign", toSubcategoryId: "sub-1" }],
      "not found in household",
    ],
    [
      "a reassignment destination outside the household",
      incomeRows,
      keep,
      [{ fromSubcategoryId: "sub-1", toSubcategoryId: "sub-foreign" }],
      "destination",
    ],
  ])("rejects %s", async (_label, existing, subcategories, reassignments, error) => {
    prismaMock.subcategory.findMany.mockResolvedValue(existing as any);
    const tier = existing === discRows ? "discretionary" : "income";

    await expect(
      subcategoryService.batchSave("hh-1", tier, { subcategories, reassignments }, CTX)
    ).rejects.toThrow(error);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ["committed", "committedItem"],
    ["discretionary", "discretionaryItem"],
  ] as const)("reassigns %s items on the tier's own table", async (tier, model) => {
    prismaMock.subcategory.findMany.mockResolvedValue([
      row("sub-a", "A", 0, { tier }),
      row("sub-other", "Other", 1, { tier }),
    ] as any);

    await subcategoryService.batchSave(
      "hh-1",
      tier,
      {
        subcategories: [{ id: "sub-other", name: "Other", sortOrder: 0 }],
        reassignments: [{ fromSubcategoryId: "sub-a", toSubcategoryId: "sub-other" }],
      },
      CTX
    );

    expect(prismaMock[model].updateMany).toHaveBeenCalledWith({
      where: { subcategoryId: "sub-a", householdId: "hh-1" },
      data: { subcategoryId: "sub-other" },
    });
    expect(prismaMock.subcategory.delete).toHaveBeenCalledWith({ where: { id: "sub-a" } });
  });

  it("audits a save without reassignments as a single change", async () => {
    prismaMock.subcategory.findMany.mockResolvedValue(incomeRows as any);
    await subcategoryService.batchSave(
      "hh-1",
      "income",
      { subcategories: keep, reassignments: [] },
      CTX
    );
    const audit = (prismaMock.auditLog.create.mock.calls[0] as any)[0].data;
    expect(audit.changes).toHaveLength(1);
  });
});

describe("subcategoryService.create concurrency", () => {
  // #136: the cap re-count + insert run inside a Serializable transaction so a
  // racing pair can't both slip past a 6→7 boundary.
  it("re-counts and inserts inside a Serializable transaction", async () => {
    prismaMock.subcategory.count.mockResolvedValue(2);
    prismaMock.subcategory.aggregate.mockResolvedValue({ _max: { sortOrder: 1 } } as any);
    prismaMock.subcategory.create.mockResolvedValue({ id: "new-1" } as any);

    await subcategoryService.create("hh-1", "income", "Bonus", CTX);

    const opts = (prismaMock.$transaction.mock.calls[0] as any)[1];
    expect(opts).toMatchObject({ isolationLevel: "Serializable" });
    expect(prismaMock.subcategory.count).toHaveBeenCalled();
  });
});

describe("subcategoryService.resetToDefaults failures", () => {
  beforeEach(() => {
    prismaMock.subcategory.findMany.mockResolvedValue([row("sub-other", "Other", 2)] as any);
    for (const model of ["incomeSource", "committedItem", "discretionaryItem"] as const) {
      prismaMock[model].groupBy.mockResolvedValue([] as any);
    }
  });

  // Defence in depth: an item added after the pre-check trips the FK RESTRICT.
  it("maps a P2003 foreign-key failure to a ValidationError", async () => {
    prismaMock.subcategory.deleteMany.mockRejectedValue(
      Object.assign(new Error("fk"), { code: "P2003" })
    );
    prismaMock.subcategory.findMany.mockResolvedValue([
      row("sub-other", "Other", 2),
      row("sub-x", "Custom", 3, { isDefault: false }),
    ] as any);

    await expect(
      subcategoryService.resetToDefaults("hh-1", { reassignments: [] }, CTX)
    ).rejects.toMatchObject({
      name: "ValidationError",
      message: expect.stringContaining("still hold items"),
    });
  });

  it("rethrows any other transaction error", async () => {
    prismaMock.subcategory.createMany.mockRejectedValue(new Error("boom"));
    await expect(
      subcategoryService.resetToDefaults("hh-1", { reassignments: [] }, CTX)
    ).rejects.toThrow("boom");
  });
});
