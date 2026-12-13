import { describe, it, expect, mock, beforeEach, afterEach, spyOn } from "bun:test";
import type { PrismaClient } from "@prisma/client";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database", () => ({ prisma: prismaMock }));

import { auditEvent, computeDiff, audited, type AuditedParams } from "./audit.service";

beforeEach(() => resetPrismaMocks());

describe("auditEvent", () => {
  let errSpy: ReturnType<typeof spyOn>;
  beforeEach(() => {
    errSpy = spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => errSpy.mockRestore());

  const prismaError = (message: string, code: string) =>
    Object.assign(new Error(message), { code });

  it("writes a single audit row and resolves on success", async () => {
    prismaMock.auditLog.create.mockResolvedValue({});
    await auditEvent({ userId: "user-1", action: "LOGIN_SUCCESS", resource: "session" });
    expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith({
      data: { userId: "user-1", action: "LOGIN_SUCCESS", resource: "session" },
    });
  });

  it("retries once on a transient Prisma error (P1001) then succeeds", async () => {
    prismaMock.auditLog.create
      .mockRejectedValueOnce(prismaError("connection refused", "P1001"))
      .mockResolvedValueOnce({});
    await auditEvent({ action: "LOGIN_FAILED", resource: "session" });
    expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(2);
  });

  it("does not retry on non-transient errors", async () => {
    const fatal = prismaError("schema drift", "P2002");
    prismaMock.auditLog.create.mockRejectedValue(fatal);
    await expect(auditEvent({ action: "LOGIN_FAILED" })).rejects.toBe(fatal);
    expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it("rethrows and structured-logs the redacted payload after retries exhaust (P2024)", async () => {
    const transient = prismaError("pool timeout", "P2024");
    prismaMock.auditLog.create.mockRejectedValue(transient);

    await expect(
      auditEvent({
        userId: "u1",
        action: "LOGIN_FAILED",
        resource: "session",
        metadata: { email: "jane@example.com" },
      })
    ).rejects.toBe(transient);

    expect(prismaMock.auditLog.create).toHaveBeenCalledTimes(2);
    const logged = JSON.stringify(errSpy.mock.calls[0]);
    expect(logged).not.toContain("jane@example.com");
    expect(logged).toContain("LOGIN_FAILED");
  });
});

describe("computeDiff", () => {
  type Rec = Record<string, unknown> | null;
  it.each<[string, Rec, Rec, string | undefined, unknown[]]>([
    [
      "updated fields only",
      { a: 1, b: 2, name: "S" },
      { a: 1, b: 3, name: "S" },
      undefined,
      [{ field: "b", before: 2, after: 3 }],
    ],
    [
      "created fields",
      null,
      { amount: 100, name: "Salary" },
      undefined,
      [
        { field: "amount", after: 100 },
        { field: "name", after: "Salary" },
      ],
    ],
    [
      "create skips null/undefined/empty-string fields",
      null,
      { name: "Tandem", notes: null, dueDate: undefined, description: "", spendType: "monthly" },
      undefined,
      [
        { field: "name", after: "Tandem" },
        { field: "spendType", after: "monthly" },
      ],
    ],
    [
      "delete keeps null fields",
      { name: "Old", notes: null },
      null,
      undefined,
      [
        { field: "name", before: "Old" },
        { field: "notes", before: null },
      ],
    ],
    [
      "create excludes universal system fields",
      null,
      {
        id: "abc",
        householdId: "hh",
        createdAt: new Date(),
        updatedAt: new Date(),
        sortOrder: 0,
        lastReviewedAt: new Date(),
        subcategoryId: "sub",
        name: "Salary",
      },
      undefined,
      [{ field: "name", after: "Salary" }],
    ],
    [
      "update excludes universal system fields",
      { id: "abc", updatedAt: new Date("2026-01-01"), spendType: "weekly" },
      { id: "abc", updatedAt: new Date("2026-04-01"), spendType: "quarterly" },
      undefined,
      [{ field: "spendType", before: "weekly", after: "quarterly" }],
    ],
    [
      "delete excludes universal system fields",
      { id: "abc", householdId: "hh", name: "Old" },
      null,
      undefined,
      [{ field: "name", before: "Old" }],
    ],
    [
      "twoFactorEnabled is hidden",
      { name: "A", twoFactorEnabled: false },
      { name: "B", twoFactorEnabled: true },
      "user",
      [{ field: "name", before: "A", after: "B" }],
    ],
    [
      "per-resource denylist applies to its resource",
      { name: "Rent", isPlannerOwned: false },
      { name: "Rent", isPlannerOwned: true },
      "committed-item",
      [],
    ],
    [
      "per-resource denylist ignores other resources",
      { isPlannerOwned: false },
      { isPlannerOwned: true },
      "some-other-resource",
      [{ field: "isPlannerOwned", before: false, after: true }],
    ],
    [
      "update descends one level into an allowlisted JSON field",
      { stalenessThresholds: { income: 30, committed: 60 }, otherField: "x" },
      { stalenessThresholds: { income: 45, committed: 60 }, otherField: "x" },
      "household-settings",
      [{ field: "stalenessThresholds.income", before: 30, after: 45 }],
    ],
    [
      "non-allowlisted JSON is an opaque change",
      { metadata: { a: 1 } },
      { metadata: { a: 2 } },
      "household-settings",
      [{ field: "metadata", before: { a: 1 }, after: { a: 2 } }],
    ],
    [
      "allowlisted JSON created from null emits sub-field creates",
      { stalenessThresholds: null },
      { stalenessThresholds: { income: 30, committed: 60 } },
      "household-settings",
      [
        { field: "stalenessThresholds.income", after: 30 },
        { field: "stalenessThresholds.committed", after: 60 },
      ],
    ],
    ["nothing before or after", null, null, undefined, []],
  ])("%s", (_label, before, after, resource, expected) => {
    expect(computeDiff(before, after, resource)).toEqual(expected as never);
  });
});

describe("audited()", () => {
  const ctx = {
    householdId: "hh_1",
    actorId: "user_1",
    actorName: "Jane Smith",
    ipAddress: "127.0.0.1",
    userAgent: "test",
  };
  const db = prismaMock as unknown as PrismaClient;
  type Row = Record<string, unknown>;
  const run = (over: Partial<AuditedParams<Row>>) =>
    audited<Row>({
      db,
      ctx,
      action: "CREATE_INCOME_SOURCE",
      resource: "income-source",
      resourceId: "inc_1",
      beforeFetch: async () => null,
      mutation: async () => ({ id: "inc_1", amount: 100 }),
      ...over,
    });
  const writtenData = () => prismaMock.auditLog.create.mock.calls[0]?.[0].data;

  beforeEach(() => prismaMock.auditLog.create.mockResolvedValue({}));

  it("returns the mutation result and writes an actor-attributed row with the diff", async () => {
    expect(await run({})).toEqual({ id: "inc_1", amount: 100 });
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith({
      data: {
        ...ctx,
        action: "CREATE_INCOME_SOURCE",
        resource: "income-source",
        resourceId: "inc_1",
        changes: [{ field: "amount", after: 100 }],
      },
    });
  });

  it("propagates (rolling back) when the audit write fails", async () => {
    prismaMock.auditLog.create.mockRejectedValue(new Error("DB error"));
    await expect(run({ beforeFetch: async () => ({ amount: 100 }) })).rejects.toThrow("DB error");
  });

  it("resolves resourceId from a function of the mutation result", async () => {
    await run({
      resourceId: (after) => String(after.id),
      mutation: async () => ({ id: "snap-123" }),
    });
    expect(writtenData()?.resourceId).toBe("snap-123");
  });

  it.each<[string, Partial<AuditedParams<Row>>]>([
    ["is empty", { resourceId: "" }],
    [
      "function resolves to empty",
      { resourceId: (after) => String(after.id), mutation: async () => ({ id: "" }) },
    ],
  ])("throws, writing no audit row, when the resource id %s", async (_label, over) => {
    await expect(run(over)).rejects.toThrow(/resourceId is empty/);
    expect(prismaMock.auditLog.create).not.toHaveBeenCalled();
  });

  it("with deletes: true, records the removed fields though the mutation returns the row", async () => {
    const row = { id: "asset-1", name: "Car", type: "vehicle" };
    expect(
      await run({ beforeFetch: async () => row, mutation: async () => row, deletes: true })
    ).toBe(row);
    expect(writtenData()?.changes).toEqual([
      { field: "name", before: "Car" },
      { field: "type", before: "vehicle" },
    ]);
  });

  it("without deletes, a mutation returning the unchanged row records no changes", async () => {
    const row = { id: "asset-1", name: "Car" };
    await run({ beforeFetch: async () => row, mutation: async () => row });
    expect(writtenData()?.changes).toEqual([]);
  });
});
