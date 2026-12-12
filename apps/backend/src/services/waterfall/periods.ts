import { prisma } from "../../config/database.js";
import type { CreatePeriodInput, UpdatePeriodInput } from "@finplan/shared";
import type { ActorCtx } from "../audit.service.js";
import { periodService } from "../period.service.js";
import { assertOwned } from "../ownership.js";
import { assertItemOwned } from "./shared.js";
import { deleteIncome } from "./income.crud.js";
import { deleteCommitted } from "./committed.crud.js";
import { deleteDiscretionary } from "./discretionary.crud.js";

// ─── Item amount periods ──────────────────────────────────────────────────────
//
// Every period operation first checks that the period's parent item belongs to
// the caller's household (periods carry itemType/itemId with no foreign key).

/** Load a period and check that both it and its parent item are the household's. */
async function assertPeriodOwned(householdId: string, id: string) {
  const period = await prisma.itemAmountPeriod.findUnique({ where: { id } });
  assertOwned(period, householdId, "Period");
  await assertItemOwned(householdId, period!.itemType, period!.itemId);
}

export async function listItemPeriods(householdId: string, itemType: string, itemId: string) {
  const narrowedType = await assertItemOwned(householdId, itemType, itemId);
  return periodService.listPeriods(householdId, narrowedType, itemId);
}

export async function createItemPeriod(
  householdId: string,
  data: CreatePeriodInput,
  ctx: ActorCtx
) {
  await assertItemOwned(householdId, data.itemType, data.itemId);
  return periodService.createPeriod(householdId, data, ctx);
}

export async function updateItemPeriod(
  householdId: string,
  id: string,
  data: UpdatePeriodInput,
  ctx: ActorCtx
) {
  await assertPeriodOwned(householdId, id);
  return periodService.updatePeriod(householdId, id, data, ctx);
}

/**
 * Delete a period. An item cannot exist without a period, so deleting its last
 * period deletes the item (with its own audit row), through the same delete
 * the item routes use.
 */
export async function deleteItemPeriod(householdId: string, id: string, ctx: ActorCtx) {
  await assertPeriodOwned(householdId, id);
  const result = await periodService.deletePeriod(householdId, id, ctx);
  if (!result?.deleteItem || !result.itemId) return;
  switch (result.itemType) {
    case "income_source":
      await deleteIncome(householdId, result.itemId, ctx);
      break;
    case "committed_item":
      await deleteCommitted(householdId, result.itemId, ctx);
      break;
    case "discretionary_item":
      await deleteDiscretionary(householdId, result.itemId, ctx);
      break;
  }
}
