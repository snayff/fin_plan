import { describe, it, expect, mock, beforeEach } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";
import { NotFoundError, ValidationError } from "../utils/errors.js";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));

const { assertOwned, assertMemberInHousehold } = await import("./ownership.js");

beforeEach(() => resetPrismaMocks());

describe("assertOwned", () => {
  it("passes for an entity owned by the household", () => {
    expect(() => assertOwned({ householdId: "hh-1" }, "hh-1", "Purchase")).not.toThrow();
  });

  // Masking: the wrong-household case must be indistinguishable from not-found.
  it.each([
    ["missing", null],
    ["in another household", { householdId: "hh-2" }],
  ])("throws the same NotFoundError when the entity is %s", (_label, entity) => {
    expect(() => assertOwned(entity, "hh-1", "Purchase")).toThrow(NotFoundError);
    expect(() => assertOwned(entity, "hh-1", "Purchase")).toThrow("Purchase not found");
  });
});

describe("assertMemberInHousehold", () => {
  const waterfall = {
    query: "findFirst" as const,
    error: "NotFoundError" as const,
    message: "Household member not found",
  };
  const assets = {
    query: "findUnique" as const,
    error: "ValidationError" as const,
    message: "Member not found in household",
  };

  it("waterfall variant: queries with findFirst scoped to the household", async () => {
    prismaMock.member.findFirst.mockResolvedValue({ id: "m-1", householdId: "hh-1" });

    await expect(assertMemberInHousehold("hh-1", "m-1", waterfall)).resolves.toBeUndefined();

    expect(prismaMock.member.findFirst).toHaveBeenCalledWith({
      where: { householdId: "hh-1", id: "m-1" },
    });
    expect(prismaMock.member.findUnique).not.toHaveBeenCalled();
  });

  it("assets variant: queries with findUnique by id", async () => {
    prismaMock.member.findUnique.mockResolvedValue({ id: "m-1", householdId: "hh-1" });

    await expect(assertMemberInHousehold("hh-1", "m-1", assets)).resolves.toBeUndefined();

    expect(prismaMock.member.findUnique).toHaveBeenCalledWith({
      where: { id: "m-1" },
      select: { id: true, householdId: true },
    });
    expect(prismaMock.member.findFirst).not.toHaveBeenCalled();
  });

  it.each([
    ["waterfall: not in the household", waterfall, "findFirst", null, NotFoundError],
    ["assets: missing", assets, "findUnique", null, ValidationError],
    [
      "assets: in another household (masked)",
      assets,
      "findUnique",
      { householdId: "hh-2" },
      ValidationError,
    ],
  ] as const)("rejects %s", async (_label, opts, query, row, error) => {
    prismaMock.member[query].mockResolvedValue(row ? { id: "m-1", ...row } : null);
    await expect(assertMemberInHousehold("hh-1", "m-1", opts)).rejects.toThrow(error);
    await expect(assertMemberInHousehold("hh-1", "m-1", opts)).rejects.toThrow(opts.message);
  });
});
