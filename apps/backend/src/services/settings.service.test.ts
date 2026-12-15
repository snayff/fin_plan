import { describe, it, expect, mock, beforeEach } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));

const { settingsService } = await import("./settings.service.js");

beforeEach(() => resetPrismaMocks());

describe("settingsService.getSettings", () => {
  it("returns the existing record when found", async () => {
    const existing = { id: "s-1", householdId: "hh-1" };
    prismaMock.householdSettings.findUnique.mockResolvedValue(existing);

    expect<unknown>(await settingsService.getSettings("hh-1")).toBe(existing);
    expect(prismaMock.householdSettings.create).not.toHaveBeenCalled();
  });

  it("auto-creates with defaults when not found", async () => {
    prismaMock.householdSettings.findUnique.mockResolvedValue(null);
    prismaMock.householdSettings.create.mockResolvedValue({
      householdId: "hh-1",
      waterfallTipDismissed: false,
    });

    const settings = await settingsService.getSettings("hh-1");

    expect(settings.waterfallTipDismissed).toBe(false);
    expect(prismaMock.householdSettings.create).toHaveBeenCalledWith({
      data: { householdId: "hh-1" },
    });
  });
});

describe("settingsService.updateSettings", () => {
  const ctx = { householdId: "hh-1", actorId: "user-1", actorName: "Jane Smith" };

  it.each([
    ["surplusBenchmarkPct", { surplusBenchmarkPct: 15 }],
    ["waterfallTipDismissed", { waterfallTipDismissed: true }],
  ] as const)("upserts %s and writes an audit entry", async (_field, data) => {
    prismaMock.householdSettings.findUnique.mockResolvedValue({
      householdId: "hh-1",
      surplusBenchmarkPct: 10,
    });
    prismaMock.householdSettings.upsert.mockResolvedValue({ householdId: "hh-1", ...data });
    prismaMock.auditLog.create.mockResolvedValue({} as any);

    const updated = await settingsService.updateSettings("hh-1", data, ctx);

    expect(updated).toMatchObject(data);
    expect(prismaMock.householdSettings.upsert).toHaveBeenCalledWith({
      where: { householdId: "hh-1" },
      create: { householdId: "hh-1", ...data },
      update: data,
    });
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "UPDATE_HOUSEHOLD_SETTINGS",
        resource: "household-settings",
        resourceId: "hh-1",
        actorId: "user-1",
      }),
    });
  });
});
