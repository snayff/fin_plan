import { describe, it, expect, mock, beforeEach } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));

import {
  assertActiveHousehold,
  assertOwnerOrAdmin,
  assertRole,
  requireMembership,
  requireOwner,
  requireOwnerOrAdmin,
} from "./authorisation";
import { AuthorizationError, NotFoundError } from "../utils/errors";

beforeEach(() => resetPrismaMocks());

const memberIs = (role: "owner" | "admin" | "member" | null) =>
  prismaMock.member.findFirst.mockResolvedValue(
    role ? { id: "m-1", householdId: "hh-1", userId: "u-1", role } : null
  );

describe("assertActiveHousehold", () => {
  it("passes when the URL id is the active household", () => {
    expect(() => assertActiveHousehold("hh-1", "hh-1")).not.toThrow();
  });

  it.each([
    ["a different household", "hh-2", "hh-1"],
    ["a missing active household", "hh-1", undefined],
  ])("masks %s as not found", (_label, url, active) => {
    expect(() => assertActiveHousehold(url, active)).toThrow(NotFoundError);
  });
});

describe("assertRole / assertOwnerOrAdmin", () => {
  it("allows owner and admin, rejects member with 403", () => {
    expect(() => assertOwnerOrAdmin("owner")).not.toThrow();
    expect(() => assertOwnerOrAdmin("admin")).not.toThrow();
    expect(() => assertOwnerOrAdmin("member")).toThrow(AuthorizationError);
  });

  it("uses a custom message when given", () => {
    expect(() => assertRole("admin", ["owner"], "Owners only")).toThrow("Owners only");
  });
});

describe("requireMembership / requireOwner / requireOwnerOrAdmin", () => {
  it("returns the membership for a member", async () => {
    memberIs("member");
    await expect(requireMembership("hh-1", "u-1")).resolves.toMatchObject({ role: "member" });
    expect(prismaMock.member.findFirst).toHaveBeenCalledWith({
      where: { householdId: "hh-1", userId: "u-1" },
    });
  });

  it.each([requireMembership, requireOwner, requireOwnerOrAdmin])(
    "%p gives a non-member 404 'Household not found' before any role check",
    async (guard) => {
      memberIs(null);
      await expect(guard("hh-1", "u-1")).rejects.toThrow(NotFoundError);
      await expect(guard("hh-1", "u-1")).rejects.toThrow("Household not found");
    }
  );

  it("requireOwner rejects an admin with 403", async () => {
    memberIs("admin");
    await expect(requireOwner("hh-1", "u-1")).rejects.toThrow(AuthorizationError);
  });

  it("requireOwnerOrAdmin accepts an admin and rejects a member", async () => {
    memberIs("admin");
    await expect(requireOwnerOrAdmin("hh-1", "u-1")).resolves.toMatchObject({ role: "admin" });
    memberIs("member");
    await expect(requireOwnerOrAdmin("hh-1", "u-1")).rejects.toThrow(AuthorizationError);
  });
});
