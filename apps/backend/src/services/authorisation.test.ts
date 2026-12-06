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

const member = (role: string) => ({ id: "m-1", householdId: "hh-1", userId: "u-1", role });

describe("assertActiveHousehold", () => {
  it("passes when the URL id is the active household", () => {
    expect(() => assertActiveHousehold("hh-1", "hh-1")).not.toThrow();
  });

  it("masks a different household as not found", () => {
    expect(() => assertActiveHousehold("hh-2", "hh-1")).toThrow(NotFoundError);
  });

  it("masks a missing active household as not found", () => {
    expect(() => assertActiveHousehold("hh-1", undefined)).toThrow(NotFoundError);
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

describe("requireMembership", () => {
  it("returns the membership for a member", async () => {
    prismaMock.member.findFirst.mockResolvedValue(member("member") as any);
    await expect(requireMembership("hh-1", "u-1")).resolves.toMatchObject({ role: "member" });
    expect(prismaMock.member.findFirst).toHaveBeenCalledWith({
      where: { householdId: "hh-1", userId: "u-1" },
    });
  });

  it("throws NotFoundError for a non-member, same as a missing household", async () => {
    prismaMock.member.findFirst.mockResolvedValue(null);
    await expect(requireMembership("hh-1", "u-1")).rejects.toThrow(NotFoundError);
    await expect(requireMembership("hh-1", "u-1")).rejects.toThrow("Household not found");
  });
});

describe("requireOwner / requireOwnerOrAdmin", () => {
  it("non-members get 404 before any role check", async () => {
    prismaMock.member.findFirst.mockResolvedValue(null);
    await expect(requireOwner("hh-1", "u-1")).rejects.toThrow(NotFoundError);
    await expect(requireOwnerOrAdmin("hh-1", "u-1")).rejects.toThrow(NotFoundError);
  });

  it("requireOwner rejects an admin with 403", async () => {
    prismaMock.member.findFirst.mockResolvedValue(member("admin") as any);
    await expect(requireOwner("hh-1", "u-1")).rejects.toThrow(AuthorizationError);
  });

  it("requireOwnerOrAdmin accepts an admin and rejects a member", async () => {
    prismaMock.member.findFirst.mockResolvedValue(member("admin") as any);
    await expect(requireOwnerOrAdmin("hh-1", "u-1")).resolves.toMatchObject({ role: "admin" });
    prismaMock.member.findFirst.mockResolvedValue(member("member") as any);
    await expect(requireOwnerOrAdmin("hh-1", "u-1")).rejects.toThrow(AuthorizationError);
  });
});
