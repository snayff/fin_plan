import { describe, it, expect, beforeEach } from "bun:test";
import { setAuthenticated } from "../test/helpers/auth";
import { server } from "../test/msw/server";
import { mockRoute } from "../test/msw/contract";
import { householdFixture, HOUSEHOLD_ID } from "../test/msw/fixtures";
import { householdService } from "./household.service";

beforeEach(() => setAuthenticated());

describe("householdService.getHouseholds", () => {
  it("returns households list from GET /api/households", async () => {
    const result = await householdService.getHouseholds();
    expect(result).toHaveLength(1);
    expect(result[0]!.household.id).toBe(HOUSEHOLD_ID);
    expect(result[0]!.household._count.memberProfiles).toBe(1);
  });
});

describe("householdService.createHousehold", () => {
  it("sends POST to /api/households and returns the created household", async () => {
    let sent: unknown;
    server.use(
      mockRoute(
        "POST /api/households",
        async ({ request }) => {
          sent = await request.json();
          return { ...householdFixture, name: "My Household" };
        },
        { status: 201 }
      )
    );
    const result = await householdService.createHousehold("My Household");
    expect(sent).toEqual({ name: "My Household" });
    expect(result.name).toBe("My Household");
  });
});

describe("householdService.switchHousehold", () => {
  it("sends POST to /api/households/:id/switch and resolves on 204", async () => {
    let switchedTo: unknown;
    server.use(
      mockRoute("POST /api/households/:id/switch", ({ params }) => {
        switchedTo = params.id;
        return undefined;
      })
    );
    await expect(householdService.switchHousehold(HOUSEHOLD_ID)).resolves.toBeUndefined();
    expect(switchedTo).toBe(HOUSEHOLD_ID);
  });
});

describe("householdService.inviteMember", () => {
  it("sends optional email and returns invite metadata", async () => {
    let sent: unknown;
    server.use(
      mockRoute(
        "POST /api/households/:id/invite",
        async ({ request }) => {
          sent = await request.json();
          return { token: "mock-invite-token", invitedEmail: "invitee@example.com" };
        },
        { status: 201 }
      )
    );
    const result = await householdService.inviteMember(
      HOUSEHOLD_ID,
      "invitee@example.com",
      "Invitee"
    );
    expect(sent).toMatchObject({ email: "invitee@example.com" });
    expect(result.token).toBe("mock-invite-token");
    expect(result.invitedEmail).toBe("invitee@example.com");
  });
});

describe("householdService.validateInvite", () => {
  it("returns masked invite metadata", async () => {
    const result = await householdService.validateInvite("invite-token");
    expect(result.householdName).toBe("Test Household");
    expect(result.emailRequired).toBe(true);
    expect(result.maskedInvitedEmail).toBe("i******@example.com");
  });
});
