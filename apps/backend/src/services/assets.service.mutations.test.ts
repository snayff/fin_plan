import { describe, it, expect, beforeEach, mock } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma.js";

mock.module("../config/database.js", () => ({ prisma: prismaMock }));
mock.module("./audit.service.js", () => ({
  audited: mock(({ mutation }: { mutation: (tx: typeof prismaMock) => unknown }) =>
    mutation(prismaMock)
  ),
  actorFields: (ctx: object) => ctx,
  computeDiff: () => [],
}));

const { assetsService } = await import("./assets.service.js");

const HOUSEHOLD_ID = "hh-1";
const ASSET_ID = "asset-1";
const ACCOUNT_ID = "account-1";
const ctx = {
  householdId: HOUSEHOLD_ID,
  actorId: "user-1",
  actorName: "Test User",
  ipAddress: "127.0.0.1",
  userAgent: "test",
};

beforeEach(() => resetPrismaMocks());

// ── Asset mutations ───────────────────────────────────────────────────────────

describe("assetsService.updateAsset", () => {
  it("updates an owned asset", async () => {
    prismaMock.asset.findUnique.mockResolvedValue({
      id: ASSET_ID,
      householdId: HOUSEHOLD_ID,
    } as any);
    prismaMock.asset.update.mockResolvedValue({ id: ASSET_ID, name: "New name" } as any);

    const result = await assetsService.updateAsset(
      HOUSEHOLD_ID,
      ASSET_ID,
      { name: "New name" },
      ctx
    );

    expect(result).toMatchObject({ id: ASSET_ID });
    expect(prismaMock.asset.update).toHaveBeenCalledWith({
      where: { id: ASSET_ID },
      data: expect.objectContaining({ name: "New name" }),
    });
  });

  it("validates the member when memberId is supplied", async () => {
    prismaMock.asset.findUnique.mockResolvedValue({
      id: ASSET_ID,
      householdId: HOUSEHOLD_ID,
    } as any);
    prismaMock.member.findUnique.mockResolvedValue({ id: "m-x", householdId: "other" } as any);

    await expect(
      assetsService.updateAsset(HOUSEHOLD_ID, ASSET_ID, { memberId: "m-x" } as any, ctx)
    ).rejects.toThrow("Member not found in household");
  });

  it("throws NotFoundError for an asset owned by another household", async () => {
    prismaMock.asset.findUnique.mockResolvedValue({ id: ASSET_ID, householdId: "other" } as any);
    await expect(
      assetsService.updateAsset(HOUSEHOLD_ID, ASSET_ID, { name: "x" }, ctx)
    ).rejects.toThrow("Asset not found");
  });
});

describe("assetsService.deleteAsset", () => {
  it("deletes an owned asset", async () => {
    prismaMock.asset.findUnique.mockResolvedValue({
      id: ASSET_ID,
      householdId: HOUSEHOLD_ID,
    } as any);
    prismaMock.asset.delete.mockResolvedValue({ id: ASSET_ID } as any);
    await assetsService.deleteAsset(HOUSEHOLD_ID, ASSET_ID, ctx);
    expect(prismaMock.asset.delete).toHaveBeenCalledWith({ where: { id: ASSET_ID } });
  });
});

describe("assetsService.recordAssetBalance", () => {
  it("creates a balance row and stamps lastReviewedAt", async () => {
    prismaMock.asset.findUnique.mockResolvedValue({
      id: ASSET_ID,
      householdId: HOUSEHOLD_ID,
    } as any);
    prismaMock.assetBalance.create.mockResolvedValue({ id: "ab-1", value: 1000 } as any);
    prismaMock.asset.update.mockResolvedValue({} as any);

    const result = await assetsService.recordAssetBalance(
      HOUSEHOLD_ID,
      ASSET_ID,
      { value: 1000, date: "2026-01-01" },
      ctx
    );

    expect(result).toMatchObject({ id: "ab-1" });
    expect(prismaMock.assetBalance.create).toHaveBeenCalledWith({
      data: { assetId: ASSET_ID, value: 1000, date: new Date("2026-01-01"), note: null },
    });
    expect(prismaMock.asset.update).toHaveBeenCalledWith({
      where: { id: ASSET_ID },
      data: { lastReviewedAt: expect.any(Date) },
    });
  });
});

describe("assetsService.confirmAsset", () => {
  it("stamps lastReviewedAt on an owned asset", async () => {
    prismaMock.asset.findUnique.mockResolvedValue({
      id: ASSET_ID,
      householdId: HOUSEHOLD_ID,
    } as any);
    prismaMock.asset.update.mockResolvedValue({ id: ASSET_ID } as any);
    await assetsService.confirmAsset(HOUSEHOLD_ID, ASSET_ID, ctx);
    expect(prismaMock.asset.update).toHaveBeenCalledWith({
      where: { id: ASSET_ID },
      data: { lastReviewedAt: expect.any(Date) },
    });
  });
});

// ── Account mutations ─────────────────────────────────────────────────────────

describe("assetsService.updateAccount", () => {
  it("clears the contribution limit when the account is no longer Savings", async () => {
    prismaMock.account.findUnique
      .mockResolvedValueOnce({ id: ACCOUNT_ID, householdId: HOUSEHOLD_ID }) // assertAccountOwned
      .mockResolvedValueOnce({
        id: ACCOUNT_ID,
        type: "Savings",
        monthlyContributionLimit: 300,
      }); // mutation read
    prismaMock.account.update.mockResolvedValue({ id: ACCOUNT_ID } as any);

    await assetsService.updateAccount(HOUSEHOLD_ID, ACCOUNT_ID, { type: "Current" } as any, ctx);

    expect(prismaMock.account.update).toHaveBeenCalledWith({
      where: { id: ACCOUNT_ID },
      data: expect.objectContaining({ type: "Current", monthlyContributionLimit: null }),
    });
  });

  it("throws NotFoundError when the account is not owned", async () => {
    prismaMock.account.findUnique.mockResolvedValue(null);
    await expect(
      assetsService.updateAccount(HOUSEHOLD_ID, ACCOUNT_ID, { name: "x" } as any, ctx)
    ).rejects.toThrow("Account not found");
  });

  it("rejects clearing memberId on an ISA account (#143)", async () => {
    prismaMock.account.findUnique
      .mockResolvedValueOnce({ id: ACCOUNT_ID, householdId: HOUSEHOLD_ID }) // assertAccountOwned
      .mockResolvedValueOnce({
        id: ACCOUNT_ID,
        type: "Savings",
        isISA: true,
        memberId: "m-1",
      }); // mutation read

    await expect(
      assetsService.updateAccount(HOUSEHOLD_ID, ACCOUNT_ID, { memberId: null } as any, ctx)
    ).rejects.toThrow("ISA accounts must have a member assigned");
    expect(prismaMock.account.update).not.toHaveBeenCalled();
  });
});

describe("assetsService.recordAccountBalance", () => {
  it("creates a balance row and stamps lastReviewedAt", async () => {
    prismaMock.account.findUnique.mockResolvedValue({
      id: ACCOUNT_ID,
      householdId: HOUSEHOLD_ID,
    } as any);
    prismaMock.accountBalance.create.mockResolvedValue({ id: "acb-1", value: 2500 } as any);
    prismaMock.account.update.mockResolvedValue({} as any);

    const result = await assetsService.recordAccountBalance(
      HOUSEHOLD_ID,
      ACCOUNT_ID,
      { value: 2500, date: "2026-02-02", note: "payday" },
      ctx
    );

    expect(result).toMatchObject({ id: "acb-1" });
    expect(prismaMock.accountBalance.create).toHaveBeenCalledWith({
      data: { accountId: ACCOUNT_ID, value: 2500, date: new Date("2026-02-02"), note: "payday" },
    });
  });
});

describe("assetsService.confirmAccount", () => {
  it("stamps lastReviewedAt on an owned account", async () => {
    prismaMock.account.findUnique.mockResolvedValue({
      id: ACCOUNT_ID,
      householdId: HOUSEHOLD_ID,
    } as any);
    prismaMock.account.update.mockResolvedValue({ id: ACCOUNT_ID } as any);
    await assetsService.confirmAccount(HOUSEHOLD_ID, ACCOUNT_ID, ctx);
    expect(prismaMock.account.update).toHaveBeenCalledWith({
      where: { id: ACCOUNT_ID },
      data: { lastReviewedAt: expect.any(Date) },
    });
  });
});

// ── ISA allowance — empty branch ──────────────────────────────────────────────

describe("assetsService.getIsaAllowanceSummary", () => {
  it("returns an empty byMember list when there are no ISA accounts", async () => {
    prismaMock.householdSettings.findUnique.mockResolvedValue({ isaAnnualLimit: 20000 } as any);
    prismaMock.account.findMany.mockResolvedValue([]);

    const result = await assetsService.getIsaAllowanceSummary(HOUSEHOLD_ID, new Date("2026-06-01"));

    expect(result.byMember).toEqual([]);
    expect(result.annualLimit).toBe(20000);
    expect(result.taxYearStart).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(result.memberlessIsaCount).toBe(0);
  });

  it("counts member-less ISA accounts as a data-quality signal (#143)", async () => {
    prismaMock.householdSettings.findUnique.mockResolvedValue({ isaAnnualLimit: 20000 } as any);
    prismaMock.account.findMany.mockResolvedValue([
      { id: "isa-1", memberId: null, member: null, isaYearContribution: 0, linkedItems: [] },
      {
        id: "isa-2",
        memberId: "m-1",
        member: { id: "m-1", name: "Alex" },
        isaYearContribution: 1000,
        linkedItems: [],
      },
    ] as any);

    const result = await assetsService.getIsaAllowanceSummary(HOUSEHOLD_ID, new Date("2026-06-01"));

    expect(result.memberlessIsaCount).toBe(1);
    expect(result.byMember).toHaveLength(1);
    expect(result.byMember[0]?.memberId).toBe("m-1");
  });
});

describe("assetsService Asset balance entries", () => {
  it("lists the full history, newest first, for an owned parent", async () => {
    prismaMock.asset.findUnique.mockResolvedValue({
      id: ASSET_ID,
      householdId: HOUSEHOLD_ID,
    } as any);
    prismaMock.assetBalance.findMany.mockResolvedValue([{ id: "b-2" }, { id: "b-1" }] as any);

    const result = await assetsService.listAssetBalances(HOUSEHOLD_ID, ASSET_ID);

    expect(result).toHaveLength(2);
    expect(prismaMock.assetBalance.findMany).toHaveBeenCalledWith({
      where: { assetId: ASSET_ID },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    });
  });

  it("list throws NotFoundError for a parent in another household", async () => {
    prismaMock.asset.findUnique.mockResolvedValue({ id: ASSET_ID, householdId: "other" } as any);
    await expect(assetsService.listAssetBalances(HOUSEHOLD_ID, ASSET_ID)).rejects.toThrow(
      "Asset not found"
    );
  });

  it("updates an owned entry and stamps lastReviewedAt", async () => {
    prismaMock.assetBalance.findFirst.mockResolvedValue({ id: "b-1" } as any);
    prismaMock.assetBalance.update.mockResolvedValue({ id: "b-1", value: 2000 } as any);
    prismaMock.asset.update.mockResolvedValue({} as any);

    const result = await assetsService.updateAssetBalance(
      HOUSEHOLD_ID,
      ASSET_ID,
      "b-1",
      { value: 2000, date: "2026-02-01" },
      ctx
    );

    expect(result).toMatchObject({ id: "b-1", value: 2000 });
    expect(prismaMock.assetBalance.findFirst).toHaveBeenCalledWith({
      where: { id: "b-1", assetId: ASSET_ID, asset: { householdId: HOUSEHOLD_ID } },
      select: { id: true },
    });
    expect(prismaMock.assetBalance.update).toHaveBeenCalledWith({
      where: { id: "b-1" },
      data: { value: 2000, date: new Date("2026-02-01") },
    });
    expect(prismaMock.asset.update).toHaveBeenCalledWith({
      where: { id: ASSET_ID },
      data: { lastReviewedAt: expect.any(Date) },
    });
  });

  it("only writes the fields supplied", async () => {
    prismaMock.assetBalance.findFirst.mockResolvedValue({ id: "b-1" } as any);
    prismaMock.assetBalance.update.mockResolvedValue({ id: "b-1" } as any);
    prismaMock.asset.update.mockResolvedValue({} as any);

    await assetsService.updateAssetBalance(HOUSEHOLD_ID, ASSET_ID, "b-1", { note: null }, ctx);

    expect(prismaMock.assetBalance.update).toHaveBeenCalledWith({
      where: { id: "b-1" },
      data: { note: null },
    });
  });

  it("update throws NotFoundError when the entry is missing or not owned", async () => {
    prismaMock.assetBalance.findFirst.mockResolvedValue(null);
    await expect(
      assetsService.updateAssetBalance(HOUSEHOLD_ID, ASSET_ID, "b-x", { value: 1 }, ctx)
    ).rejects.toThrow("Balance not found");
    expect(prismaMock.assetBalance.update).not.toHaveBeenCalled();
  });

  it("deletes an owned entry", async () => {
    prismaMock.assetBalance.findFirst.mockResolvedValue({ id: "b-1" } as any);
    prismaMock.assetBalance.delete.mockResolvedValue({ id: "b-1" } as any);

    await assetsService.deleteAssetBalance(HOUSEHOLD_ID, ASSET_ID, "b-1", ctx);

    expect(prismaMock.assetBalance.delete).toHaveBeenCalledWith({ where: { id: "b-1" } });
  });

  it("delete throws NotFoundError when the entry is not owned", async () => {
    prismaMock.assetBalance.findFirst.mockResolvedValue(null);
    await expect(
      assetsService.deleteAssetBalance(HOUSEHOLD_ID, ASSET_ID, "b-x", ctx)
    ).rejects.toThrow("Balance not found");
    expect(prismaMock.assetBalance.delete).not.toHaveBeenCalled();
  });
});

describe("assetsService Account balance entries", () => {
  it("lists the full history, newest first, for an owned parent", async () => {
    prismaMock.account.findUnique.mockResolvedValue({
      id: ACCOUNT_ID,
      householdId: HOUSEHOLD_ID,
    } as any);
    prismaMock.accountBalance.findMany.mockResolvedValue([{ id: "b-2" }, { id: "b-1" }] as any);

    const result = await assetsService.listAccountBalances(HOUSEHOLD_ID, ACCOUNT_ID);

    expect(result).toHaveLength(2);
    expect(prismaMock.accountBalance.findMany).toHaveBeenCalledWith({
      where: { accountId: ACCOUNT_ID },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    });
  });

  it("list throws NotFoundError for a parent in another household", async () => {
    prismaMock.account.findUnique.mockResolvedValue({
      id: ACCOUNT_ID,
      householdId: "other",
    } as any);
    await expect(assetsService.listAccountBalances(HOUSEHOLD_ID, ACCOUNT_ID)).rejects.toThrow(
      "Account not found"
    );
  });

  it("updates an owned entry and stamps lastReviewedAt", async () => {
    prismaMock.accountBalance.findFirst.mockResolvedValue({ id: "b-1" } as any);
    prismaMock.accountBalance.update.mockResolvedValue({ id: "b-1", value: 2000 } as any);
    prismaMock.account.update.mockResolvedValue({} as any);

    const result = await assetsService.updateAccountBalance(
      HOUSEHOLD_ID,
      ACCOUNT_ID,
      "b-1",
      { value: 2000, date: "2026-02-01" },
      ctx
    );

    expect(result).toMatchObject({ id: "b-1", value: 2000 });
    expect(prismaMock.accountBalance.findFirst).toHaveBeenCalledWith({
      where: { id: "b-1", accountId: ACCOUNT_ID, account: { householdId: HOUSEHOLD_ID } },
      select: { id: true },
    });
    expect(prismaMock.accountBalance.update).toHaveBeenCalledWith({
      where: { id: "b-1" },
      data: { value: 2000, date: new Date("2026-02-01") },
    });
    expect(prismaMock.account.update).toHaveBeenCalledWith({
      where: { id: ACCOUNT_ID },
      data: { lastReviewedAt: expect.any(Date) },
    });
  });

  it("only writes the fields supplied", async () => {
    prismaMock.accountBalance.findFirst.mockResolvedValue({ id: "b-1" } as any);
    prismaMock.accountBalance.update.mockResolvedValue({ id: "b-1" } as any);
    prismaMock.account.update.mockResolvedValue({} as any);

    await assetsService.updateAccountBalance(HOUSEHOLD_ID, ACCOUNT_ID, "b-1", { note: null }, ctx);

    expect(prismaMock.accountBalance.update).toHaveBeenCalledWith({
      where: { id: "b-1" },
      data: { note: null },
    });
  });

  it("update throws NotFoundError when the entry is missing or not owned", async () => {
    prismaMock.accountBalance.findFirst.mockResolvedValue(null);
    await expect(
      assetsService.updateAccountBalance(HOUSEHOLD_ID, ACCOUNT_ID, "b-x", { value: 1 }, ctx)
    ).rejects.toThrow("Balance not found");
    expect(prismaMock.accountBalance.update).not.toHaveBeenCalled();
  });

  it("deletes an owned entry", async () => {
    prismaMock.accountBalance.findFirst.mockResolvedValue({ id: "b-1" } as any);
    prismaMock.accountBalance.delete.mockResolvedValue({ id: "b-1" } as any);

    await assetsService.deleteAccountBalance(HOUSEHOLD_ID, ACCOUNT_ID, "b-1", ctx);

    expect(prismaMock.accountBalance.delete).toHaveBeenCalledWith({ where: { id: "b-1" } });
  });

  it("delete throws NotFoundError when the entry is not owned", async () => {
    prismaMock.accountBalance.findFirst.mockResolvedValue(null);
    await expect(
      assetsService.deleteAccountBalance(HOUSEHOLD_ID, ACCOUNT_ID, "b-x", ctx)
    ).rejects.toThrow("Balance not found");
    expect(prismaMock.accountBalance.delete).not.toHaveBeenCalled();
  });
});
