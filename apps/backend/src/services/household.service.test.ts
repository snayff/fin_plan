import { describe, it, expect, mock, beforeEach } from "bun:test";
import { createHash } from "crypto";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";
import { buildUser, buildHousehold, buildHouseholdInvite, buildMember } from "../test/fixtures";

mock.module("../config/database", () => ({ prisma: prismaMock }));

// JWT and password utils used by acceptInvite
mock.module("../utils/jwt", () => ({
  generateAccessToken: mock(() => "access-token"),
  generateRefreshToken: mock(() => "refresh-token"),
  hashToken: mock(() => "hashed-token"),
  generateTokenFamily: mock(() => "family-id"),
}));
mock.module("../utils/password", () => ({
  hashPassword: mock(() => Promise.resolve("hashed-password")),
  TIMING_EQUALIZATION_HASH: "$2b$12$mockedTimingEqualizationHash",
}));

import { householdService, updateMemberRole } from "./household.service";
import { AuthorizationError, ConflictError, NotFoundError, ValidationError } from "../utils/errors";

// The caller is "u-1" acting in "hh-1" throughout.
const CTX = { householdId: "hh-1", actorId: "u-1", actorName: "Owner" };
const ACTOR = { actorId: "u-1", actorName: "Owner" };

/** The caller's own membership, as resolved by requireMembership. */
const callerMember = (role: "owner" | "admin" | "member") =>
  buildMember({ id: "m-caller", householdId: "hh-1", userId: "u-1", role });

const callerIs = (role: "owner" | "admin" | "member" | null) =>
  prismaMock.member.findFirst.mockResolvedValue(role ? callerMember(role) : null);

const expectAudit = (fields: Record<string, unknown>) =>
  expect(prismaMock.auditLog.create).toHaveBeenCalledWith({
    data: expect.objectContaining(fields),
  });

const seededRows = () =>
  prismaMock.subcategory.createMany.mock.calls[0]![0].data as { householdId: string }[];

beforeEach(() => {
  resetPrismaMocks();
  prismaMock.auditLog.create.mockResolvedValue({} as any);
});

// ─── createHousehold ────────────────────────────────────────────────────────

describe("householdService.createHousehold", () => {
  beforeEach(() => {
    prismaMock.user.findUnique.mockResolvedValue(buildUser({ name: "Jane Smith" }));
    prismaMock.household.create.mockResolvedValue(buildHousehold({ id: "hh-new", name: "Home" }));
  });

  it("builds the household, owner, settings and seeded subcategories in one audited transaction", async () => {
    prismaMock.member.create.mockResolvedValue(buildMember({ householdId: "hh-new" }));

    const result = await householdService.createHousehold("u-1", "Home", ACTOR);

    expect(result).toMatchObject({ id: "hh-new", name: "Home" });
    expect(prismaMock.member.create).toHaveBeenCalledWith({
      data: { householdId: "hh-new", userId: "u-1", name: "Jane Smith", role: "owner" },
    });
    expect(prismaMock.householdSettings.create).toHaveBeenCalledWith({
      data: { householdId: "hh-new" },
    });
    expect(seededRows()).toHaveLength(16); // 3 income + 7 committed + 6 discretionary
    expect(seededRows().every((r) => r.householdId === "hh-new")).toBe(true);
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "u-1" },
      data: { activeHouseholdId: "hh-new" },
    });
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expectAudit({
      action: "CREATE_HOUSEHOLD",
      resource: "household",
      resourceId: "hh-new",
      householdId: "hh-new",
      actorId: "u-1",
      changes: expect.arrayContaining([{ field: "name", after: "Home" }]),
    });
  });

  // #135: a failing later write rejects the transaction, so nothing persists.
  it("propagates a mid-transaction failure without seeding or switching", async () => {
    prismaMock.member.create.mockResolvedValue(buildMember({ householdId: "hh-new" }));
    prismaMock.householdSettings.create.mockRejectedValue(new Error("settings insert failed"));

    await expect(householdService.createHousehold("u-1", "Home", ACTOR)).rejects.toThrow(
      "settings insert failed"
    );
    expect(prismaMock.subcategory.createMany).not.toHaveBeenCalled();
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("maps a P2002 member-name collision to a ConflictError", async () => {
    prismaMock.member.create.mockRejectedValue({ code: "P2002" });
    await expect(householdService.createHousehold("u-1", "Home", ACTOR)).rejects.toThrow(
      ConflictError
    );
  });
});

// ─── reads and switching ────────────────────────────────────────────────────

describe("householdService reads and switching", () => {
  it("getUserHouseholds lists the user's memberships oldest first", async () => {
    prismaMock.member.findMany.mockResolvedValue([buildMember({ householdId: "hh-1" })]);

    const result = await householdService.getUserHouseholds("u-1");

    expect(result[0]?.householdId).toBe("hh-1");
    expect(prismaMock.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "u-1" }, orderBy: { joinedAt: "asc" } })
    );
  });

  it("getHouseholdDetails returns the household for a member", async () => {
    callerIs("member");
    prismaMock.household.findUnique.mockResolvedValue({
      ...buildHousehold({ id: "hh-1" }),
      memberProfiles: [callerMember("member")],
    });

    const result = await householdService.getHouseholdDetails("hh-1", "u-1");

    expect(result?.memberProfiles).toHaveLength(1);
    expect(prismaMock.household.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "hh-1" } })
    );
  });

  it("switchHousehold updates and audits the active household", async () => {
    prismaMock.member.findFirst.mockResolvedValue(buildMember({ householdId: "hh-2" }));
    prismaMock.user.findUnique.mockResolvedValue({ activeHouseholdId: "hh-1" });
    prismaMock.user.update.mockResolvedValue({ activeHouseholdId: "hh-2" });

    await householdService.switchHousehold("u-1", "hh-2", { ...ACTOR, householdId: "hh-2" });

    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "u-1" }, data: { activeHouseholdId: "hh-2" } })
    );
    expectAudit({
      action: "SWITCH_HOUSEHOLD",
      resource: "household",
      resourceId: "hh-2",
      householdId: "hh-2",
      changes: [{ field: "activeHouseholdId", before: "hh-1", after: "hh-2" }],
    });
  });

  it.each([
    ["switchHousehold", () => householdService.switchHousehold("u-1", "hh-1", CTX)],
    ["getHouseholdDetails", () => householdService.getHouseholdDetails("hh-1", "u-1")],
    ["leaveHousehold", () => householdService.leaveHousehold("hh-1", "u-1", CTX)],
  ])("%s masks a non-member as NotFoundError", async (_name, call) => {
    callerIs(null);
    await expect(call()).rejects.toThrow(NotFoundError);
  });
});

// ─── owner/admin guard matrix ───────────────────────────────────────────────

describe("household capability guards", () => {
  const guarded = [
    ["renameHousehold", "member", () => householdService.renameHousehold("hh-1", "u-1", "X", CTX)],
    ["removeMember", "member", () => householdService.removeMember("hh-1", "u-1", "m-2", CTX)],
    [
      "inviteMember",
      "member",
      () => householdService.inviteMember("hh-1", "u-1", "jane@example.com", "Jane", "member", CTX),
    ],
    ["cancelInvite", "member", () => householdService.cancelInvite("hh-1", "u-1", "inv-1", CTX)],
    ["delete (owner-only)", "admin", () => householdService.delete("hh-1", CTX)],
  ] as const;

  it.each(guarded)("%s masks a non-member as NotFoundError", async (_name, _role, call) => {
    callerIs(null);
    await expect(call()).rejects.toThrow(NotFoundError);
  });

  it.each(guarded)("%s forbids a %s caller", async (_name, role, call) => {
    callerIs(role);
    await expect(call()).rejects.toThrow(AuthorizationError);
    expect(prismaMock.member.delete).not.toHaveBeenCalled();
    expect(prismaMock.household.delete).not.toHaveBeenCalled();
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
  });
});

// ─── renameHousehold ─────────────────────────────────────────────────────────

describe("householdService.renameHousehold", () => {
  it.each(["owner", "admin"] as const)("lets an %s rename, audited", async (role) => {
    callerIs(role);
    const household = buildHousehold({ id: "hh-1", name: "Old Name" });
    prismaMock.household.findUnique.mockResolvedValue(household);
    prismaMock.household.update.mockResolvedValue({ ...household, name: "New Name" });

    const result = await householdService.renameHousehold("hh-1", "u-1", "New Name", CTX);

    expect(result.name).toBe("New Name");
    expect(prismaMock.household.update).toHaveBeenCalledWith({
      where: { id: "hh-1" },
      data: { name: "New Name" },
    });
    expectAudit({ action: "UPDATE_HOUSEHOLD", resource: "household", resourceId: "hh-1" });
  });
});

// ─── removeMember ────────────────────────────────────────────────────────────

describe("householdService.removeMember", () => {
  const target = (overrides: Parameters<typeof buildMember>[0] = {}) =>
    prismaMock.member.findUnique.mockResolvedValue(
      buildMember({ id: "m-2", householdId: "hh-1", userId: "u-2", role: "member", ...overrides })
    );

  it.each(["owner", "admin"] as const)("lets an %s remove a member, audited", async (role) => {
    callerIs(role);
    target();
    prismaMock.user.findUnique.mockResolvedValue({ activeHouseholdId: "hh-9" });

    await householdService.removeMember("hh-1", "u-1", "m-2", CTX);

    expect(prismaMock.member.delete).toHaveBeenCalledWith({ where: { id: "m-2" } });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
    expectAudit({ action: "REMOVE_MEMBER", resource: "household-member", resourceId: "m-2" });
  });

  it("repoints the removed user's active household inside the delete transaction", async () => {
    prismaMock.member.findFirst
      .mockResolvedValueOnce(callerMember("owner"))
      .mockResolvedValueOnce(buildMember({ householdId: "hh-2" })); // their other membership
    target();
    prismaMock.user.findUnique.mockResolvedValue({ activeHouseholdId: "hh-1" });
    let inTx = false;
    let updatedInTx: boolean | undefined;
    prismaMock.$transaction.mockImplementation(async (fn) => {
      inTx = true;
      try {
        return await fn(prismaMock);
      } finally {
        inTx = false;
      }
    });
    prismaMock.user.update.mockImplementation((async () => {
      updatedInTx = inTx;
      return {};
    }) as any);

    await householdService.removeMember("hh-1", "u-1", "m-2", CTX);

    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "u-2" },
      data: { activeHouseholdId: "hh-2" },
    });
    expect(updatedInTx).toBe(true);
  });

  it.each([
    ["the caller themselves", "owner", { userId: "u-1", role: "owner" }, ValidationError],
    ["the owner", "admin", { role: "owner" }, AuthorizationError],
    ["a peer admin, as admin", "admin", { role: "admin" }, AuthorizationError],
  ] as const)("refuses to remove %s", async (_label, callerRole, overrides, error) => {
    callerIs(callerRole);
    target(overrides);
    await expect(householdService.removeMember("hh-1", "u-1", "m-2", CTX)).rejects.toThrow(error);
    expect(prismaMock.member.delete).not.toHaveBeenCalled();
  });
});

// ─── leaveHousehold ──────────────────────────────────────────────────────────

describe("householdService.leaveHousehold", () => {
  const leaving = (role: "owner" | "member") => {
    callerIs(role);
    prismaMock.member.findUnique.mockResolvedValue(callerMember(role));
  };

  it("removes the membership, audited, leaving another active household alone", async () => {
    leaving("member");
    prismaMock.user.findUnique.mockResolvedValue({ activeHouseholdId: "hh-2" });

    await householdService.leaveHousehold("hh-1", "u-1", CTX);

    expect(prismaMock.member.delete).toHaveBeenCalledWith({ where: { id: "m-caller" } });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
    expectAudit({
      action: "LEAVE_HOUSEHOLD",
      resource: "household-member",
      resourceId: "m-caller",
      actorId: "u-1",
    });
  });

  it("switches the active household to another membership when leaving the active one", async () => {
    leaving("member");
    prismaMock.member.findFirst
      .mockResolvedValueOnce(callerMember("member"))
      .mockResolvedValueOnce(buildMember({ householdId: "hh-2" }));
    prismaMock.user.findUnique.mockResolvedValue({ activeHouseholdId: "hh-1" });

    await householdService.leaveHousehold("hh-1", "u-1", CTX);

    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "u-1" },
      data: { activeHouseholdId: "hh-2" },
    });
  });

  it("refuses to let the sole owner leave", async () => {
    leaving("owner");
    prismaMock.member.count.mockResolvedValue(1);
    await expect(householdService.leaveHousehold("hh-1", "u-1", CTX)).rejects.toThrow(
      ValidationError
    );
  });

  it("lets an owner leave when another owner remains", async () => {
    leaving("owner");
    prismaMock.member.count.mockResolvedValue(2);
    prismaMock.user.findUnique.mockResolvedValue({ activeHouseholdId: "hh-2" });

    await householdService.leaveHousehold("hh-1", "u-1", CTX);

    expect(prismaMock.member.delete).toHaveBeenCalled();
  });
});

// ─── invites ─────────────────────────────────────────────────────────────────

describe("householdService.inviteMember", () => {
  const invite = (name = "Jane Smith") =>
    householdService.inviteMember("hh-1", "u-1", " Jane@Example.com ", name, "admin", CTX);

  beforeEach(() => {
    prismaMock.member.findFirst
      .mockResolvedValueOnce(callerMember("owner"))
      .mockResolvedValueOnce(null); // no existing member with that email
    prismaMock.household.findUnique.mockResolvedValue(buildHousehold({ id: "hh-1" }));
    prismaMock.householdInvite.findFirst.mockResolvedValue(null);
  });

  it("creates a placeholder member and a linked invite for the normalised email, audited", async () => {
    prismaMock.member.create.mockResolvedValue(buildMember({ id: "placeholder-1", userId: null }));
    prismaMock.householdInvite.create.mockResolvedValue(buildHouseholdInvite());

    const result = await invite();

    expect(result.email).toBe("jane@example.com");
    expect(prismaMock.member.create).toHaveBeenCalledWith({
      data: { householdId: "hh-1", userId: null, name: "Jane Smith", role: "admin" },
    });
    expect(prismaMock.householdInvite.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        householdId: "hh-1",
        email: "jane@example.com",
        tokenHash: createHash("sha256").update(result.token).digest("hex"),
        createdByUserId: "u-1",
        intendedRole: "admin",
        memberId: "placeholder-1",
      }),
    });
    expectAudit({ action: "INVITE_MEMBER", resource: "household-invite", actorId: "u-1" });
  });

  it.each([
    [
      "the household is missing",
      () => prismaMock.household.findUnique.mockResolvedValue(null),
      NotFoundError,
    ],
    [
      "the email already belongs to a member",
      () =>
        prismaMock.member.findFirst
          .mockReset()
          .mockResolvedValueOnce(callerMember("owner"))
          .mockResolvedValueOnce(buildMember()),
      ConflictError,
    ],
    [
      "an active invite already exists",
      () => prismaMock.householdInvite.findFirst.mockResolvedValue(buildHouseholdInvite()),
      ConflictError,
    ],
    [
      "the placeholder name is taken (P2002)",
      () => prismaMock.member.create.mockRejectedValue({ code: "P2002" }),
      ConflictError,
    ],
  ] as const)("rejects when %s", async (_label, arrange, error) => {
    arrange();
    await expect(invite()).rejects.toThrow(error);
    expect(prismaMock.householdInvite.create).not.toHaveBeenCalled();
  });
});

describe("householdService.cancelInvite", () => {
  it("lets an admin cancel a pending invite, audited", async () => {
    callerIs("admin");
    prismaMock.householdInvite.findUnique.mockResolvedValue(
      buildHouseholdInvite({ id: "inv-1", householdId: "hh-1" })
    );

    await householdService.cancelInvite("hh-1", "u-1", "inv-1", CTX);

    expect(prismaMock.householdInvite.delete).toHaveBeenCalledWith({ where: { id: "inv-1" } });
    expectAudit({ action: "CANCEL_INVITE", resource: "household-invite", resourceId: "inv-1" });
  });
});

describe("householdService.validateInviteToken", () => {
  it("looks the invite up by the token's SHA-256 hash", async () => {
    const invite = buildHouseholdInvite({ id: "inv-1" });
    prismaMock.householdInvite.findUnique.mockResolvedValue(invite);

    await expect(householdService.validateInviteToken("raw-token")).resolves.toBe(invite as any);
    expect(prismaMock.householdInvite.findUnique).toHaveBeenCalledWith({
      where: { tokenHash: createHash("sha256").update("raw-token").digest("hex") },
      include: { household: true },
    });
  });

  it.each([
    ["unknown", null, NotFoundError],
    ["already used", buildHouseholdInvite({ usedAt: new Date() }), ValidationError],
    ["expired", buildHouseholdInvite({ expiresAt: new Date(Date.now() - 1000) }), ValidationError],
  ] as const)("rejects an %s invite", async (_label, invite, error) => {
    prismaMock.householdInvite.findUnique.mockResolvedValue(invite);
    await expect(householdService.validateInviteToken("tok")).rejects.toThrow(error);
  });
});

// ─── invite acceptance ───────────────────────────────────────────────────────

const pendingInvite = (overrides: Parameters<typeof buildHouseholdInvite>[0] = {}) =>
  prismaMock.householdInvite.findUnique.mockResolvedValue(
    buildHouseholdInvite({
      id: "inv-1",
      householdId: "hh-invited",
      email: "jane@example.com",
      intendedRole: "admin",
      household: { id: "hh-invited", name: "The Smiths" },
      ...overrides,
    })
  );

const invitedHouseholdMemberCreate = () =>
  prismaMock.member.create.mock.calls.find((c) => c[0].data.householdId === "hh-invited");

describe("householdService.acceptInvite", () => {
  const newUser = { name: "Jane Smith", email: "Jane@Example.com", password: "verysecure123" };

  beforeEach(() => {
    prismaMock.user.findUnique.mockResolvedValue(null); // no existing account
    prismaMock.user.create.mockResolvedValue(buildUser({ id: "new-user" }));
    prismaMock.household.create.mockResolvedValue(buildHousehold({ id: "personal-hh" }));
    prismaMock.member.create.mockResolvedValue(buildMember());
    prismaMock.user.update.mockResolvedValue(
      buildUser({ id: "new-user", email: "jane@example.com" })
    );
  });

  it("creates the user and personal household, joins, marks used, audits and issues a remembered session", async () => {
    pendingInvite();

    const result = await householdService.acceptInvite("tok", newUser, {
      ipAddress: "127.0.0.1",
      userAgent: "test-agent",
    });

    expect(result).toMatchObject({ accessToken: "access-token", refreshToken: "refresh-token" });
    expect(seededRows().every((r) => r.householdId === "personal-hh")).toBe(true);
    expect(invitedHouseholdMemberCreate()?.[0].data).toMatchObject({
      userId: "new-user",
      role: "admin",
    });
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "new-user" },
      data: { activeHouseholdId: "hh-invited" },
    });
    expect(prismaMock.householdInvite.update).toHaveBeenCalledWith({
      where: { id: "inv-1" },
      data: { usedAt: expect.any(Date) },
    });
    expectAudit({
      action: "ACCEPT_INVITE",
      resource: "household-invite",
      resourceId: "inv-1",
      householdId: "hh-invited",
      actorId: "new-user",
    });
    expect(prismaMock.refreshToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ rememberMe: true, userAgent: "test-agent" }),
    });
  });

  it("links the new user to the invite's placeholder instead of creating a duplicate", async () => {
    pendingInvite({ memberId: "placeholder-1" });

    await householdService.acceptInvite("tok", newUser, {});

    expect(prismaMock.member.update).toHaveBeenCalledWith({
      where: { id: "placeholder-1" },
      data: { userId: "new-user" },
    });
    expect(invitedHouseholdMemberCreate()).toBeUndefined();
  });

  it("rejects an email that does not match the invite", async () => {
    pendingInvite();
    await expect(
      householdService.acceptInvite("tok", { ...newUser, email: "other@example.com" }, {})
    ).rejects.toThrow(ValidationError);
  });

  it("rejects an existing account's email with the generic registration error", async () => {
    pendingInvite();
    prismaMock.user.findUnique.mockResolvedValue(buildUser());
    await expect(householdService.acceptInvite("tok", newUser, {})).rejects.toThrow(
      /^Registration failed/
    );
    expect(prismaMock.user.create).not.toHaveBeenCalled();
  });
});

describe("householdService.joinViaInvite", () => {
  const join = () => householdService.joinViaInvite("tok", "u-2", ACTOR);

  beforeEach(() => {
    prismaMock.user.findUnique.mockResolvedValue(
      buildUser({ id: "u-2", email: "jane@example.com", name: "Jane Smith" })
    );
    prismaMock.member.findFirst.mockResolvedValue(null); // not yet a member
  });

  it("creates the membership, switches to and marks the invite used, audited under the invited household", async () => {
    pendingInvite();

    const result = await join();

    expect(result).toMatchObject({ id: "hh-invited" });
    expect(prismaMock.member.create).toHaveBeenCalledWith({
      data: { householdId: "hh-invited", userId: "u-2", name: "Jane Smith", role: "admin" },
    });
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "u-2" },
      data: { activeHouseholdId: "hh-invited" },
    });
    expect(prismaMock.householdInvite.update).toHaveBeenCalled();
    expectAudit({ action: "JOIN_VIA_INVITE", householdId: "hh-invited", actorId: "u-1" });
  });

  it("links the invite's placeholder member instead of creating a new one", async () => {
    pendingInvite({ memberId: "placeholder-1" });

    await join();

    expect(prismaMock.member.update).toHaveBeenCalledWith({
      where: { id: "placeholder-1" },
      data: { userId: "u-2" },
    });
    expect(prismaMock.member.create).not.toHaveBeenCalled();
  });

  it.each([
    [
      "the user is missing",
      () => prismaMock.user.findUnique.mockResolvedValue(null),
      NotFoundError,
    ],
    [
      "the account email does not match",
      () => prismaMock.user.findUnique.mockResolvedValue(buildUser({ email: "x@example.com" })),
      ValidationError,
    ],
    [
      "already a member",
      () => prismaMock.member.findFirst.mockResolvedValue(buildMember()),
      ConflictError,
    ],
    [
      "a P2002 race",
      () => prismaMock.member.create.mockRejectedValue({ code: "P2002" }),
      ConflictError,
    ],
  ] as const)("rejects when %s", async (_label, arrange, error) => {
    pendingInvite();
    arrange();
    await expect(join()).rejects.toThrow(error);
  });
});

// ─── delete ──────────────────────────────────────────────────────────────────

describe("householdService.delete", () => {
  it("audits the cascade counts, removes item periods and deletes the household", async () => {
    callerIs("owner");
    const ids = (prefix: string, n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `${prefix}-${i}` }));
    prismaMock.member.count.mockResolvedValue(2);
    prismaMock.asset.count.mockResolvedValue(3);
    prismaMock.account.count.mockResolvedValue(4);
    prismaMock.snapshot.count.mockResolvedValue(7);
    prismaMock.incomeSource.findMany.mockResolvedValue(ids("inc", 1));
    prismaMock.committedItem.findMany.mockResolvedValue(ids("com", 5));
    prismaMock.discretionaryItem.findMany.mockResolvedValue(ids("dis", 6));
    prismaMock.user.findMany.mockResolvedValue([]);

    await householdService.delete("hh-1", CTX);

    expectAudit({
      action: "DELETE_HOUSEHOLD",
      resource: "household",
      resourceId: "hh-1",
      actorId: "u-1",
      metadata: {
        cascaded: {
          members: 2,
          assets: 3,
          accounts: 4,
          income: 1,
          committed: 5,
          discretionary: 6,
          snapshots: 7,
        },
      },
    });
    const periodIds = prismaMock.itemAmountPeriod.deleteMany.mock.calls[0]![0]!.where!.itemId;
    expect((periodIds as { in: string[] }).in).toHaveLength(12);
    expect(prismaMock.household.delete).toHaveBeenCalledWith({ where: { id: "hh-1" } });
  });
});

// ─── updateMemberRole ────────────────────────────────────────────────────────

describe("updateMemberRole", () => {
  // The caller's role comes from the auth middleware; only the target is looked up.
  const change = (callerRole: string, newRole: "admin" | "member") =>
    updateMemberRole({ householdId: "hh-1", callerRole, targetUserId: "u-2", newRole }, CTX);
  const targetRole = (role: "owner" | "admin" | "member" | null) =>
    prismaMock.member.findFirst.mockResolvedValue(
      role ? buildMember({ id: "m-2", userId: "u-2", householdId: "hh-1", role }) : null
    );

  it.each(["owner", "admin"])("lets an %s promote a member to admin, audited", async (caller) => {
    targetRole("member");
    prismaMock.member.update.mockResolvedValue(buildMember({ id: "m-2", role: "admin" }));

    await change(caller, "admin");

    expect(prismaMock.member.update).toHaveBeenCalledWith({
      where: { id: "m-2" },
      data: { role: "admin" },
    });
    expectAudit({ action: "UPDATE_MEMBER_ROLE", resource: "household-member", resourceId: "u-2" });
  });

  it.each([
    ["the target is missing", "owner", null, "admin", NotFoundError],
    ["the target is the owner", "owner", "owner", "member", AuthorizationError],
    ["an admin acts on another admin", "admin", "admin", "member", AuthorizationError],
    ["an admin demotes", "admin", "member", "member", AuthorizationError],
    ["a plain member promotes", "member", "member", "admin", AuthorizationError],
  ] as const)("rejects when %s", async (_label, caller, target, newRole, error) => {
    targetRole(target);
    await expect(change(caller, newRole)).rejects.toThrow(error);
    expect(prismaMock.member.update).not.toHaveBeenCalled();
  });
});
