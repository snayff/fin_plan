import { describe, it, expect, mock, beforeEach } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";
import { buildMember } from "../test/fixtures";

mock.module("../config/database", () => ({ prisma: prismaMock }));

import { memberService } from "./member.service";
import { AuthorizationError, ConflictError, NotFoundError, ValidationError } from "../utils/errors";

// The caller is "u-1" acting in "hh-1" throughout.
const ctx = { householdId: "hh-1", actorId: "u-1", actorName: "Owner" };

const callerIs = (role: "owner" | "admin" | "member") =>
  prismaMock.member.findFirst.mockResolvedValue(
    buildMember({ id: "m-caller", householdId: "hh-1", userId: "u-1", role })
  );

/** The member being edited or deleted: an unlinked profile in hh-1 by default. */
const target = (overrides: Parameters<typeof buildMember>[0] = {}) =>
  prismaMock.member.findUnique.mockResolvedValue(
    buildMember({ id: "m-1", householdId: "hh-1", userId: null, name: "Bob", ...overrides })
  );

const itemCounts = (income = 0, committed = 0, discretionary = 0, assets = 0, accounts = 0) => {
  prismaMock.incomeSource.count.mockResolvedValue(income);
  prismaMock.committedItem.count.mockResolvedValue(committed);
  prismaMock.discretionaryItem.count.mockResolvedValue(discretionary);
  prismaMock.asset.count.mockResolvedValue(assets);
  prismaMock.account.count.mockResolvedValue(accounts);
};

const expectAudit = (fields: Record<string, unknown>) =>
  expect(prismaMock.auditLog.create).toHaveBeenCalledWith({
    data: expect.objectContaining(fields),
  });

beforeEach(() => {
  resetPrismaMocks();
  callerIs("owner");
  prismaMock.auditLog.create.mockResolvedValue({} as any);
});

describe("memberService.createMember", () => {
  it.each(["owner", "admin"] as const)(
    "lets an %s create a profile with its gift person in one audited transaction",
    async (role) => {
      callerIs(role);
      prismaMock.member.create.mockResolvedValue(
        buildMember({ id: "m-new", householdId: "hh-1", name: "Sis", userId: null })
      );

      const result = await memberService.createMember(
        "hh-1",
        "u-1",
        { name: "Sis", dateOfBirth: "1990-01-01" },
        ctx
      );

      expect(result.name).toBe("Sis");
      expect(prismaMock.member.create).toHaveBeenCalledWith({
        data: {
          householdId: "hh-1",
          userId: null,
          name: "Sis",
          dateOfBirth: new Date("1990-01-01"),
          retirementYear: null,
          role: "member",
        },
      });
      // An existing gift person of the same name is left untouched (update: {}).
      expect(prismaMock.giftPerson.upsert).toHaveBeenCalledWith({
        where: { householdId_name: { householdId: "hh-1", name: "Sis" } },
        create: { householdId: "hh-1", name: "Sis", memberId: "m-new" },
        update: {},
      });
      expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
      expectAudit({ action: "CREATE_MEMBER_PROFILE", resource: "member-profile", actorId: "u-1" });
    }
  );

  it("rejects a plain member", async () => {
    callerIs("member");
    await expect(memberService.createMember("hh-1", "u-1", { name: "Sis" }, ctx)).rejects.toThrow(
      AuthorizationError
    );
  });

  it("maps a P2002 unique violation to ConflictError", async () => {
    prismaMock.member.create.mockRejectedValue({ code: "P2002" });
    await expect(memberService.createMember("hh-1", "u-1", { name: "Dup" }, ctx)).rejects.toThrow(
      ConflictError
    );
  });
});

describe("memberService.listMembers", () => {
  it("returns the household's members", async () => {
    prismaMock.member.findMany.mockResolvedValue([buildMember(), buildMember()]);
    expect(await memberService.listMembers("hh-1")).toHaveLength(2);
    expect(prismaMock.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { householdId: "hh-1" } })
    );
  });
});

describe("memberService.updateMember", () => {
  it("applies name, dateOfBirth and retirementYear patches, audited", async () => {
    target();
    prismaMock.member.update.mockResolvedValue(buildMember({ id: "m-1", name: "Bobby" }));

    const result = await memberService.updateMember(
      "hh-1",
      "u-1",
      "m-1",
      { name: "Bobby", dateOfBirth: "1990-01-01", retirementYear: 2055 },
      ctx
    );

    expect(result.name).toBe("Bobby");
    expect(prismaMock.member.update).toHaveBeenCalledWith({
      where: { id: "m-1" },
      data: { name: "Bobby", dateOfBirth: new Date("1990-01-01"), retirementYear: 2055 },
    });
    expectAudit({ action: "UPDATE_MEMBER_PROFILE", resource: "member-profile", resourceId: "m-1" });
  });

  it.each([
    ["their own profile, as a plain member", "member", "u-1"],
    ["another member's profile, as an admin", "admin", "u-2"],
  ] as const)("allows editing %s", async (_label, role, targetUserId) => {
    callerIs(role);
    target({ userId: targetUserId });
    prismaMock.member.update.mockResolvedValue(buildMember({ retirementYear: 2055 }));

    const result = await memberService.updateMember(
      "hh-1",
      "u-1",
      "m-1",
      { retirementYear: 2055 },
      ctx
    );

    expect(result.retirementYear).toBe(2055);
  });

  it.each([
    [
      "a plain member edits another's profile",
      () => {
        callerIs("member");
        target({ userId: "u-2" });
      },
      AuthorizationError,
    ],
    [
      "the member is missing",
      () => prismaMock.member.findUnique.mockResolvedValue(null),
      NotFoundError,
    ],
    ["the member is in another household", () => target({ householdId: "other" }), NotFoundError],
  ] as const)("rejects when %s", async (_label, arrange, error) => {
    arrange();
    await expect(
      memberService.updateMember("hh-1", "u-1", "m-1", { name: "x" }, ctx)
    ).rejects.toThrow(error);
    expect(prismaMock.member.update).not.toHaveBeenCalled();
  });

  it("maps a P2002 unique violation to ConflictError", async () => {
    target();
    prismaMock.member.update.mockRejectedValue({ code: "P2002" });
    await expect(
      memberService.updateMember("hh-1", "u-1", "m-1", { name: "Dup" }, ctx)
    ).rejects.toThrow(ConflictError);
  });
});

describe("memberService.deleteMember", () => {
  it.each(["owner", "admin"] as const)(
    "lets an %s delete an unassigned profile, unlinking gift people, audited",
    async (role) => {
      callerIs(role);
      target();
      itemCounts();

      await memberService.deleteMember("hh-1", "u-1", "m-1", ctx);

      expect(prismaMock.giftPerson.updateMany).toHaveBeenCalledWith({
        where: { householdId: "hh-1", memberId: "m-1" },
        data: { memberId: null },
      });
      expect(prismaMock.member.delete).toHaveBeenCalledWith({ where: { id: "m-1" } });
      expect(prismaMock.incomeSource.updateMany).not.toHaveBeenCalled();
      expectAudit({
        action: "DELETE_MEMBER_PROFILE",
        resource: "member-profile",
        resourceId: "m-1",
      });
    }
  );

  it("reassigns every item type to the target, then deletes the member", async () => {
    prismaMock.member.findUnique
      .mockResolvedValueOnce(buildMember({ id: "m-1", householdId: "hh-1", userId: null }))
      .mockResolvedValueOnce(buildMember({ id: "m-2", householdId: "hh-1" })); // target, inside tx
    itemCounts(1, 1, 1, 1, 1);

    await memberService.deleteMember("hh-1", "u-1", "m-1", ctx, "m-2");

    const reassign = {
      where: { householdId: "hh-1", memberId: "m-1" },
      data: { memberId: "m-2" },
    };
    for (const model of [
      prismaMock.incomeSource,
      prismaMock.committedItem,
      prismaMock.discretionaryItem,
      prismaMock.asset,
      prismaMock.account,
    ]) {
      expect(model.updateMany).toHaveBeenCalledWith(reassign);
    }
    expect(prismaMock.member.delete).toHaveBeenCalledWith({ where: { id: "m-1" } });
  });

  it.each([
    ["the caller is a plain member", () => callerIs("member"), undefined, AuthorizationError],
    [
      "the member is missing",
      () => prismaMock.member.findUnique.mockResolvedValue(null),
      undefined,
      NotFoundError,
    ],
    [
      "the member has a linked user account",
      () => target({ userId: "u-2" }),
      undefined,
      ValidationError,
    ],
    [
      "items are assigned and no target is given",
      () => {
        target();
        itemCounts(2);
      },
      undefined,
      ValidationError,
    ],
    [
      "the reassignment target does not exist",
      () => {
        prismaMock.member.findUnique
          .mockResolvedValueOnce(buildMember({ id: "m-1", householdId: "hh-1", userId: null }))
          .mockResolvedValueOnce(null);
        itemCounts(1);
      },
      "missing",
      NotFoundError,
    ],
  ] as const)("rejects when %s", async (_label, arrange, reassignTo, error) => {
    arrange();
    await expect(memberService.deleteMember("hh-1", "u-1", "m-1", ctx, reassignTo)).rejects.toThrow(
      error
    );
    expect(prismaMock.member.delete).not.toHaveBeenCalled();
  });
});

describe("memberService.getItemCountsForMember", () => {
  it("sums counts across all item types", async () => {
    itemCounts(1, 2, 3, 4, 5);
    expect(await memberService.getItemCountsForMember("hh-1", "m-1")).toEqual({
      total: 15,
      income: 1,
      committed: 2,
      discretionary: 3,
      assets: 4,
      accounts: 5,
    });
  });
});
