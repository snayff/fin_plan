import { describe, it, expect } from "bun:test";
import {
  userResponseSchema,
  authSessionResponseSchema,
  householdDetailResponseSchema,
  membershipResponseSchema,
  inviteDetailResponseSchema,
  errorResponseSchema,
  messageResponseSchema,
  financialSummaryResponseSchema,
  isaAllowanceResponseSchema,
  yearBudgetResponseSchema,
} from "./responses";
import { apiContract, noContent } from "./api-contract";

// The backend journey tests check these schemas against real responses
// (apps/backend/src/test/journeys/api-contract.journey.test.ts). The tests here
// pin the guarantees that a passing journey cannot show on its own: that a
// leaked field is rejected, and the drift points that were fixed stay fixed.

const ISO = "2026-01-01T00:00:00.000Z";

const validUser = {
  id: "u1",
  email: "jane@example.com",
  name: "Jane Smith",
  activeHouseholdId: null,
  createdAt: ISO,
  updatedAt: ISO,
  preferences: {
    currency: "GBP",
    dateFormat: "DD/MM/YYYY",
    theme: "dark",
    defaultInflationRate: 2.5,
  },
};

const member = {
  id: "m1",
  householdId: "h1",
  userId: "u1",
  name: "Jane Smith",
  role: "owner" as const,
  dateOfBirth: null,
  retirementYear: null,
  joinedAt: ISO,
  createdAt: ISO,
  updatedAt: ISO,
};

const household = { id: "h1", name: "Smith household", createdAt: ISO, updatedAt: ISO };

describe("user and session allowlists", () => {
  it("parses a user", () => {
    expect(userResponseSchema.parse(validUser)).toEqual(validUser);
  });

  it("requires ISO 8601 datetimes", () => {
    expect(() => userResponseSchema.parse({ ...validUser, createdAt: "2026-01-01" })).toThrow();
  });

  it.each(["passwordHash", "twoFactorSecret", "twoFactorBackupCodes"])(
    "rejects a leaked %s",
    (field) => {
      expect(() => userResponseSchema.parse({ ...validUser, [field]: "x" })).toThrow();
    }
  );

  it("a session carries the user and access token, never a refresh token", () => {
    const session = { user: validUser, accessToken: "a" };
    expect(authSessionResponseSchema.parse(session)).toEqual(session);
    expect(() => authSessionResponseSchema.parse({ ...session, refreshToken: "r" })).toThrow();
  });

  it("rejects a field leaked on the nested user", () => {
    expect(() =>
      authSessionResponseSchema.parse({
        user: { ...validUser, passwordHash: "x" },
        accessToken: "a",
      })
    ).toThrow();
  });
});

describe("household responses", () => {
  it("household details list member profiles and pending invites", () => {
    const details = {
      ...household,
      memberProfiles: [
        { ...member, user: { id: "u1", name: "Jane Smith", email: "jane@example.com" } },
      ],
      invites: [
        {
          id: "i1",
          email: "john@example.com",
          intendedRole: "member" as const,
          expiresAt: ISO,
          createdAt: ISO,
        },
      ],
    };
    expect(householdDetailResponseSchema.parse(details)).toEqual(details);
    expect(() => householdDetailResponseSchema.parse({ ...details, members: [] })).toThrow();
  });

  it("a pending invite never carries its token hash", () => {
    const invite = {
      id: "i1",
      email: "j@example.com",
      intendedRole: null,
      expiresAt: ISO,
      createdAt: ISO,
    };
    expect(() =>
      householdDetailResponseSchema.parse({
        ...household,
        memberProfiles: [],
        invites: [{ ...invite, tokenHash: "abc" }],
      })
    ).toThrow();
  });

  it("a membership counts member profiles", () => {
    const membership = { ...member, household: { ...household, _count: { memberProfiles: 2 } } };
    expect(membershipResponseSchema.parse(membership)).toEqual(membership);
    expect(() =>
      membershipResponseSchema.parse({
        ...membership,
        household: { ...household, _count: { members: 2 } },
      })
    ).toThrow();
  });

  it("an invite with no email has a null masked email", () => {
    const info = {
      householdId: "h1",
      householdName: "Home",
      emailRequired: false,
      maskedInvitedEmail: null,
    };
    expect(inviteDetailResponseSchema.parse(info)).toEqual(info);
  });
});

describe("other response schemas", () => {
  it("the error envelope is strict", () => {
    const err = { error: { code: "NOT_FOUND", message: "missing", statusCode: 404 } };
    expect(errorResponseSchema.parse(err)).toEqual(err);
    expect(() =>
      errorResponseSchema.parse({ error: { code: "X", message: "m", stack: "trace" } })
    ).toThrow();
  });

  it("messageResponseSchema rejects extra fields", () => {
    expect(() => messageResponseSchema.parse({ message: "ok", code: 1 })).toThrow();
  });

  it("the financial summary allows a null net worth and requires sparklines", () => {
    const current = {
      netWorth: null,
      income: 5000,
      committed: 1200,
      discretionary: 800,
      surplus: 3000,
    };
    const sparklines = {
      netWorth: [],
      income: [{ date: "2026-01-01", value: 4800 }],
      committed: [],
      discretionary: [],
      surplus: [],
    };
    expect(financialSummaryResponseSchema.safeParse({ current, sparklines }).success).toBe(true);
    expect(financialSummaryResponseSchema.safeParse({ current }).success).toBe(false);
  });

  it("the ISA allowance uses calendar dates", () => {
    const summary = {
      taxYearStart: "2026-04-06",
      taxYearEnd: "2027-04-05",
      daysRemaining: 200,
      annualLimit: 20000,
      byMember: [],
      memberlessIsaCount: 0,
    };
    expect(isaAllowanceResponseSchema.parse(summary)).toEqual(summary);
    expect(() => isaAllowanceResponseSchema.parse({ ...summary, taxYearStart: ISO })).toThrow();
  });

  it("an unsaved year budget has null id and timestamps", () => {
    const transient = {
      id: null,
      householdId: "h1",
      year: 2026,
      purchaseBudget: 0,
      giftBudget: 0,
      createdAt: null,
      updatedAt: null,
    };
    expect(yearBudgetResponseSchema.parse(transient)).toEqual(transient);
  });
});

describe("apiContract", () => {
  it("keys are a method and an absolute path", () => {
    for (const key of Object.keys(apiContract)) {
      expect(key).toMatch(/^(GET|POST|PUT|PATCH|DELETE) \/[A-Za-z0-9/:_-]*$/);
    }
  });

  it("result-less routes are 204s with no body", () => {
    expect(apiContract["POST /api/auth/logout"]).toBe(noContent);
    expect(noContent.safeParse(undefined).success).toBe(true);
    expect(noContent.safeParse({}).success).toBe(false);
  });
});
