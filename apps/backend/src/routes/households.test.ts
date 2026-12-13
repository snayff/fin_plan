import { describe, it, expect, mock } from "bun:test";
import { AuthenticationError } from "../utils/errors";
import {
  OVERSIZED_ID,
  authMiddleware,
  itRejects,
  itRequiresAuth,
  mockAuthModule,
  serviceMock,
  useRouteApp,
  userOnlyAuth,
  type RejectCase,
} from "../test/helpers/route-kit";

const HH = "household-1";
const joinedAt = new Date("2025-01-01T00:00:00Z");
const mockHousehold = { id: HH, name: "Test Household", createdAt: joinedAt, updatedAt: joinedAt };
const mockMemberProfile = {
  id: "member-profile-1",
  householdId: HH,
  userId: null,
  name: "Profile One",
  role: "member",
  dateOfBirth: null,
  retirementYear: null,
  joinedAt,
};

const householdService = serviceMock({
  getUserHouseholds: [
    {
      id: "membership-1",
      householdId: HH,
      userId: "user-1",
      role: "owner",
      joinedAt,
      household: { ...mockHousehold, _count: { members: 1 } },
    },
  ],
  createHousehold: mockHousehold,
  switchHousehold: undefined,
  getHouseholdDetails: {
    ...mockHousehold,
    members: [
      {
        id: "membership-1",
        householdId: HH,
        userId: "user-1",
        role: "owner",
        joinedAt,
        user: { id: "user-1", name: "Test User", email: "test@test.com" },
      },
    ],
    invites: [],
  },
  renameHousehold: { ...mockHousehold, name: "Renamed Household" },
  inviteMember: { token: "mock-invite-token" },
  removeMember: undefined,
  cancelInvite: undefined,
  leaveHousehold: undefined,
  delete: undefined,
});
const memberService = serviceMock({
  listMembers: [mockMemberProfile],
  createMember: mockMemberProfile,
  updateMember: { ...mockMemberProfile, name: "Updated Name" },
  deleteMember: undefined,
});
const updateMemberRole = mock(() => Promise.resolve({}));

mock.module("../services/member.service", () => ({ memberService }));
mock.module("../services/household.service", () => ({ householdService, updateMemberRole }));
mockAuthModule();

import { householdRoutes } from "./households";

const api = useRouteApp(householdRoutes, "/api", {
  mocks: [householdService, memberService],
  auth: { householdId: HH, name: "Test User" },
});
const actor = expect.objectContaining({ actorId: "user-1" });
const forbidden = () =>
  Object.assign(new Error("Only household owners can perform this action"), {
    statusCode: 403,
    code: "FORBIDDEN",
  });

const profiles = `/api/households/${HH}/member-profiles`;

itRequiresAuth(api, [
  { method: "GET", url: "/api/households" },
  { method: "POST", url: "/api/households", payload: { name: "Test Household" } },
  { method: "GET", url: `/api/households/${HH}` },
  { method: "PATCH", url: `/api/households/${HH}`, payload: { name: "Updated Name" } },
  { method: "POST", url: `/api/households/${HH}/switch` },
  { method: "POST", url: `/api/households/${HH}/invite`, payload: {} },
  { method: "DELETE", url: `/api/households/${HH}/members/member-user-2` },
  { method: "DELETE", url: `/api/households/${HH}/invites/invite-1` },
  { method: "DELETE", url: `/api/households/${HH}/leave` },
  { method: "DELETE", url: `/api/households/${HH}`, notCalled: [householdService.delete] },
  { method: "GET", url: profiles },
  { method: "POST", url: profiles, payload: { name: "New Member" } },
  { method: "PATCH", url: `${profiles}/member-profile-1`, payload: { name: "Updated Name" } },
  { method: "DELETE", url: `${profiles}/member-profile-1` },
]);

itRejects(api, 400, [
  ...[
    ["POST", "/api/households", {}, "name missing"],
    ["POST", "/api/households", { name: "" }, "name empty"],
    ["PATCH", `/api/households/${HH}`, {}, "name missing"],
  ].map(
    ([method, url, payload, name]) =>
      ({ method, url, payload, name, code: "VALIDATION_ERROR" }) as RejectCase
  ),
  {
    method: "POST",
    url: `/api/households/${HH}/invite`,
    payload: { name: "Invited Person" },
    name: "email missing",
  },
  {
    method: "POST",
    url: `/api/households/${HH}/invite`,
    payload: { email: "invitee@example.com" },
    name: "name missing",
  },
  {
    method: "POST",
    url: `/api/households/${HH}/invite`,
    payload: { email: "bad-email", name: "Invited Person" },
    name: "invalid email",
  },
  { method: "POST", url: profiles, payload: {}, name: "name missing" },
  // Route param validation (#SEC-6): over-length ids never reach the service.
  {
    method: "GET",
    url: `/api/households/${OVERSIZED_ID}`,
    name: "malformed id",
    code: "VALIDATION_ERROR",
    notCalled: [householdService.getHouseholdDetails],
  },
  {
    method: "POST",
    url: `/api/households/${OVERSIZED_ID}/switch`,
    name: "malformed id",
    notCalled: [householdService.switchHousehold],
  },
  {
    method: "DELETE",
    url: `/api/households/${HH}/members/${OVERSIZED_ID}`,
    name: "malformed memberId",
    notCalled: [householdService.removeMember],
  },
  {
    method: "PATCH",
    url: `/api/households/${HH}/members/${OVERSIZED_ID}/role`,
    payload: { role: "member" },
    name: "malformed userId",
  },
]);

// A URL naming any household but the active one answers 404 and touches nothing.
const otherHousehold: Array<[string, any, object | undefined, ReturnType<typeof mock>]> = [
  ["GET", "/api/households/household-abc", undefined, householdService.getHouseholdDetails],
  ["DELETE", "/api/households/some-other-id", undefined, householdService.delete],
  ["GET", "/api/households/other-household/member-profiles", undefined, memberService.listMembers],
  [
    "POST",
    "/api/households/other-household/member-profiles",
    { name: "New Member" },
    memberService.createMember,
  ],
  // The active-household guard runs before body validation, so a caller cannot
  // tell "household exists" from "does not" via a validation-error differential.
  ["POST", "/api/households/other-household/member-profiles", {}, memberService.createMember],
  [
    "PATCH",
    "/api/households/other-household/member-profiles/member-profile-1",
    { name: "Updated Name" },
    memberService.updateMember,
  ],
  [
    "DELETE",
    "/api/households/other-household/member-profiles/member-profile-1",
    undefined,
    memberService.deleteMember,
  ],
  [
    "POST",
    "/api/households/household-9/invite",
    { email: "x@example.com", name: "X" },
    householdService.inviteMember,
  ],
  [
    "DELETE",
    "/api/households/household-9/members/member-1",
    undefined,
    householdService.removeMember,
  ],
  [
    "DELETE",
    "/api/households/household-9/invites/invite-1",
    undefined,
    householdService.cancelInvite,
  ],
  ["PATCH", "/api/households/household-9/members/user-2/role", { role: "admin" }, updateMemberRole],
];
itRejects(
  api,
  404,
  otherHousehold.map(([method, url, payload, fn]) => ({
    method,
    url,
    payload,
    name: "non-active household",
    notCalled: [fn],
  }))
);

describe("households", () => {
  it("GET /api/households lists the caller's households", async () => {
    const res = await api.get("/api/households");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveLength(1);
    expect(res.json()[0].householdId).toBe(HH);
    expect(householdService.getUserHouseholds).toHaveBeenCalledWith("user-1");
  });

  it("POST /api/households returns 201 and creates for the caller", async () => {
    const res = await api.post("/api/households", { name: "My New Household" });
    expect(res.statusCode).toBe(201);
    expect(res.json().id).toBe(HH);
    expect(householdService.createHousehold).toHaveBeenCalledWith(
      "user-1",
      "My New Household",
      actor
    );
  });

  it("GET /api/households/:id returns the active household's details", async () => {
    const res = await api.get(`/api/households/${HH}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().id).toBe(HH);
    expect(householdService.getHouseholdDetails).toHaveBeenCalledWith(HH, "user-1");
  });

  it("PATCH /api/households/:id renames it", async () => {
    const res = await api.patch(`/api/households/${HH}`, { name: "Renamed Household" });
    expect(res.statusCode).toBe(200);
    expect(res.json().name).toBe("Renamed Household");
    expect(householdService.renameHousehold).toHaveBeenCalledWith(
      HH,
      "user-1",
      "Renamed Household",
      actor
    );
  });

  it("POST /api/households/:id/switch returns 204 and switches to the named household", async () => {
    const res = await api.post("/api/households/household-xyz/switch");
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe("");
    expect(householdService.switchHousehold).toHaveBeenCalledWith(
      "user-1",
      "household-xyz",
      expect.objectContaining({ actorId: "user-1", householdId: "household-xyz" })
    );
  });

  it("DELETE /api/households/:id deletes the active household (scoped by middleware)", async () => {
    const res = await api.delete(`/api/households/${HH}`);
    expect(res.statusCode).toBe(204);
    expect(householdService.delete).toHaveBeenCalledWith(
      HH,
      expect.objectContaining({ actorId: "user-1", householdId: HH })
    );
  });

  it("DELETE /api/households/:id returns 403 when the service refuses", async () => {
    householdService.delete.mockRejectedValueOnce(forbidden());
    const res = await api.delete(`/api/households/${HH}`);
    expect(res.statusCode).toBe(403);
  });
});

describe("invites and members", () => {
  const invite = { email: "invitee@example.com", name: "Invited Person" };

  it("POST /invite returns 201 with a token", async () => {
    const res = await api.post(`/api/households/${HH}/invite`, invite);
    expect(res.statusCode).toBe(201);
    expect(typeof res.json().token).toBe("string");
    expect(householdService.inviteMember).toHaveBeenCalledWith(
      HH,
      "user-1",
      "invitee@example.com",
      "Invited Person",
      "member",
      expect.any(Object)
    );
  });

  it("POST /invite returns invitedEmail when the invite is email-bound", async () => {
    householdService.inviteMember.mockResolvedValue({
      token: "mock-invite-token",
      email: "invitee@example.com",
    });
    const res = await api.post(`/api/households/${HH}/invite`, invite);
    expect(res.statusCode).toBe(201);
    expect(res.json().invitedEmail).toBe("invitee@example.com");
  });

  it.each([
    ["members/user-to-remove", "removeMember", "user-to-remove"],
    ["invites/invite-abc", "cancelInvite", "invite-abc"],
  ] as const)("DELETE /%s returns 204 and calls %s", async (path, method, id) => {
    const res = await api.delete(`/api/households/${HH}/${path}`);
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe("");
    expect(householdService[method]).toHaveBeenCalledWith(HH, "user-1", id, actor);
  });

  it("DELETE /leave returns 204 and leaves the named household", async () => {
    const res = await api.delete("/api/households/household-xyz/leave");
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe("");
    expect(householdService.leaveHousehold).toHaveBeenCalledWith("household-xyz", "user-1", actor);
  });
});

describe("member profiles", () => {
  it("GET lists members of the active household only", async () => {
    const res = await api.get(profiles);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveLength(1);
    expect(memberService.listMembers).toHaveBeenCalledTimes(1);
    expect(memberService.listMembers).toHaveBeenCalledWith(HH);
  });

  it("POST returns 201 and passes the parsed data", async () => {
    const res = await api.post(profiles, { name: "New Member", retirementYear: 2055 });
    expect(res.statusCode).toBe(201);
    expect(res.json().id).toBe("member-profile-1");
    expect(memberService.createMember).toHaveBeenCalledWith(
      HH,
      "user-1",
      expect.objectContaining({ name: "New Member", retirementYear: 2055 }),
      actor
    );
  });

  it("POST returns 403 when the caller is not the owner", async () => {
    memberService.createMember.mockRejectedValue(forbidden());
    const res = await api.post(profiles, { name: "New Member" });
    expect(res.statusCode).toBe(403);
  });

  it("PATCH returns 200 with the updated member", async () => {
    const res = await api.patch(`${profiles}/member-profile-1`, {
      name: "Updated Name",
      retirementYear: 2060,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().name).toBe("Updated Name");
    expect(memberService.updateMember).toHaveBeenCalledWith(
      HH,
      "user-1",
      "member-profile-1",
      expect.objectContaining({ name: "Updated Name", retirementYear: 2060 }),
      actor
    );
  });

  it.each([
    ["without reassignment when the body is empty", undefined, undefined],
    [
      "with the reassignment target",
      { reassignToMemberId: "member-profile-2" },
      "member-profile-2",
    ],
  ])("DELETE returns 204 and deletes %s", async (_, payload, target) => {
    const res = await api.delete(`${profiles}/member-profile-1`, payload);
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe("");
    expect(memberService.deleteMember).toHaveBeenCalledWith(
      HH,
      "user-1",
      "member-profile-1",
      actor,
      target
    );
  });
});

describe("export/import route co-location", () => {
  // The household URL-space is defined in one module: registering householdRoutes
  // alone must expose the export/import household routes (sub-registered), with the
  // emitted paths unchanged.
  it.each([
    ["GET", "/api/households/export"],
    ["POST", "/api/households/import"],
    ["POST", "/api/households/validate-import"],
  ])("registers %s %s under the household module", (method, url) => {
    expect(api.app.hasRoute({ method: method as any, url })).toBe(true);
  });
});

describe("auth scope per route", () => {
  it.each([
    ["POST", "/api/households/household-9/switch", undefined],
    ["PATCH", "/api/households/household-9", { name: "New name" }],
    ["DELETE", "/api/households/household-9/leave", undefined],
  ] as const)(
    "%s %s is user-scoped (works with no active household)",
    async (method, url, payload) => {
      authMiddleware.mockImplementation(async () => {
        throw new AuthenticationError("No active household");
      });
      const res = await api.inject({ method, url, ...(payload ? { payload } : {}) });
      expect(res.statusCode).toBeLessThan(300);
      expect(userOnlyAuth).toHaveBeenCalled();
    }
  );

  it("audits rename and leave under the target household", async () => {
    await api.patch("/api/households/household-9", { name: "New name" });
    await api.delete("/api/households/household-9/leave");

    const target = expect.objectContaining({ householdId: "household-9" });
    expect(householdService.renameHousehold).toHaveBeenCalledWith(
      "household-9",
      "user-1",
      "New name",
      target
    );
    expect(householdService.leaveHousehold).toHaveBeenCalledWith("household-9", "user-1", target);
  });
});
