import { prisma } from "../../config/database.js";
import type { ActorCtx } from "../audit.service.js";
import type { CreateCommittedItemInput, UpdateCommittedItemInput } from "@finplan/shared";
import { findOwned } from "../crud.js";
import {
  enrichItemsWithPeriods,
  validateMemberOwnership,
  validateSubcategoryOwnership,
} from "./shared.js";
import {
  confirmTierItem,
  createTierItem,
  deleteTierItem,
  updateTierItem,
  type TierSpec,
} from "./tier-mutations.js";

// ─── Committed items ──────────────────────────────────────────────────────────

const COMMITTED: TierSpec<"committedItem"> = { model: "committedItem", itemType: "committed_item" };
const LABEL = "Committed item";

export async function listCommitted(householdId: string) {
  const items = await prisma.committedItem.findMany({
    where: { householdId },
    orderBy: { sortOrder: "asc" },
  });
  return enrichItemsWithPeriods(householdId, items, "committed_item");
}

/** One committed item as the lists return it: with its amount and periods. */
export async function getCommitted(householdId: string, id: string) {
  const item = await findOwned("committedItem", householdId, id, LABEL);
  const [enriched] = await enrichItemsWithPeriods(householdId, [item], "committed_item");
  return enriched!;
}

async function validateRefs(householdId: string, data: UpdateCommittedItemInput) {
  if (data.subcategoryId) {
    await validateSubcategoryOwnership(householdId, data.subcategoryId, "committed");
  }
  if (data.memberId) {
    await validateMemberOwnership(householdId, data.memberId);
  }
}

export async function createCommitted(
  householdId: string,
  data: CreateCommittedItemInput,
  ctx: ActorCtx
) {
  await validateRefs(householdId, data);
  const { amount: _amount, startDate: _startDate, endDate: _endDate, ...itemData } = data;
  const row = { ...itemData, spendType: data.spendType ?? "monthly" };
  return createTierItem(COMMITTED, householdId, data, row, ctx);
}

export async function updateCommitted(
  householdId: string,
  id: string,
  data: UpdateCommittedItemInput,
  ctx: ActorCtx
) {
  await findOwned("committedItem", householdId, id, LABEL);
  await validateRefs(householdId, data);
  return updateTierItem(COMMITTED, householdId, id, data, ctx);
}

export async function deleteCommitted(householdId: string, id: string, ctx: ActorCtx) {
  await findOwned("committedItem", householdId, id, LABEL);
  await deleteTierItem(COMMITTED, householdId, id, ctx);
}

export async function confirmCommitted(householdId: string, id: string, ctx: ActorCtx) {
  await findOwned("committedItem", householdId, id, LABEL);
  return confirmTierItem(COMMITTED, id, ctx);
}
