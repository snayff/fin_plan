/**
 * Test data factory functions.
 * Each call returns a fresh row, typed against the Prisma schema, that can be
 * customised via overrides.
 */

import type { FullModelFixture, ModelFixture } from "../mocks/prisma";

let counter = 0;

function nextId() {
  counter++;
  return `00000000-0000-0000-0000-${String(counter).padStart(12, "0")}`;
}

/** Reset the counter between test suites if needed */
export function resetFixtureCounter() {
  counter = 0;
}

const CREATED = new Date("2025-01-01T00:00:00Z");

export function buildUser(overrides: ModelFixture<"User"> = {}): FullModelFixture<"User"> {
  const id = nextId();
  return {
    id,
    email: `user-${id}@test.com`,
    passwordHash: "$2b$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ012",
    name: `Test User`,
    preferences: {
      currency: "USD",
      dateFormat: "MM/DD/YYYY",
      theme: "light",
      defaultInflationRate: 2.5,
    },
    twoFactorEnabled: false,
    twoFactorSecret: null,
    activeHouseholdId: null,
    createdAt: CREATED,
    updatedAt: CREATED,
    ...overrides,
  };
}

export function buildHousehold(
  overrides: ModelFixture<"Household"> = {}
): FullModelFixture<"Household"> {
  const id = nextId();
  return {
    id,
    name: "Test Household",
    createdAt: CREATED,
    updatedAt: CREATED,
    ...overrides,
  };
}

export function buildMember(overrides: ModelFixture<"Member"> = {}): FullModelFixture<"Member"> {
  const id = nextId();
  return {
    id,
    householdId: "household-1",
    userId: "user-1",
    name: "Test User",
    role: "owner" as const,
    dateOfBirth: null,
    retirementYear: null,
    joinedAt: CREATED,
    createdAt: CREATED,
    updatedAt: CREATED,
    ...overrides,
  };
}

export function buildHouseholdInvite(
  overrides: ModelFixture<"HouseholdInvite"> = {}
): FullModelFixture<"HouseholdInvite"> {
  const id = nextId();
  return {
    id,
    householdId: "household-1",
    email: "invitee@test.com",
    tokenHash: "a".repeat(64),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    usedAt: null,
    createdByUserId: "user-1",
    intendedRole: null,
    memberId: null,
    createdAt: CREATED,
    ...overrides,
  };
}
