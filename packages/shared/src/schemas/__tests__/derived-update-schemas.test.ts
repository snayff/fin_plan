import { describe, expect, it } from "bun:test";
import {
  updateCommittedItemSchema,
  updateDiscretionaryItemSchema,
  updateIncomeSourceSchema,
} from "../waterfall.schemas";
import { updateAccountSchema, updateAssetSchema } from "../assets.schemas";
import { updateGiftEventSchema, updateGiftPersonSchema } from "../gifts.schemas";
import { updateMemberSchema } from "../household.schemas";

// Update schemas are derived from their create schemas. These pin the
// behaviour the derivation must keep: every field optional, no create
// defaults applied, and create-only fields dropped.
describe("derived update schemas", () => {
  it("accept an empty patch without applying create defaults", () => {
    expect(updateCommittedItemSchema.parse({})).toEqual({});
    expect(updateDiscretionaryItemSchema.parse({})).toEqual({});
    expect(updateIncomeSourceSchema.parse({})).toEqual({});
    expect(updateAssetSchema.parse({})).toEqual({});
    expect(updateAccountSchema.parse({})).toEqual({});
    expect(updateGiftPersonSchema.parse({})).toEqual({});
    expect(updateGiftEventSchema.parse({})).toEqual({});
    expect(updateMemberSchema.parse({})).toEqual({});
  });

  it("drop the opening-period dates from waterfall item updates", () => {
    const parsed = updateCommittedItemSchema.parse({
      name: "Rent",
      startDate: "2026-01-01",
      endDate: "2026-12-31",
    });
    expect(parsed).toEqual({ name: "Rent" });
  });

  it("drop the type and opening balance from asset and account updates", () => {
    expect(updateAssetSchema.parse({ name: "Car", type: "Vehicle", initialValue: 100 })).toEqual({
      name: "Car",
    });
    expect(updateAccountSchema.parse({ name: "ISA", type: "Savings" })).toEqual({ name: "ISA" });
  });

  it("still validate the fields they keep", () => {
    expect(updateCommittedItemSchema.safeParse({ amount: -1 }).success).toBe(false);
    expect(updateIncomeSourceSchema.safeParse({ frequency: "daily" }).success).toBe(false);
    expect(updateMemberSchema.safeParse({ name: "" }).success).toBe(false);
  });

  it("keep the cross-field rules on account updates", () => {
    expect(updateAccountSchema.safeParse({ isISA: true, memberId: null }).success).toBe(false);
    // A proceeds account needs a disposal date; a date alone just closes the account.
    expect(updateAccountSchema.safeParse({ disposalAccountId: "acc-1" }).success).toBe(false);
    expect(updateAccountSchema.safeParse({ disposedAt: "2026-01-01" }).success).toBe(true);
  });

  it("let a gift event update clear its own date", () => {
    expect(updateGiftEventSchema.parse({ dateMonth: null, dateDay: null })).toEqual({
      dateMonth: null,
      dateDay: null,
    });
  });
});
