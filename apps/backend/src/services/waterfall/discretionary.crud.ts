import { prisma } from "../../config/database.js";
import type { ActorCtx } from "../audit.service.js";
import type { CreateDiscretionaryItemInput, UpdateDiscretionaryItemInput } from "@finplan/shared";
import { findOwned } from "../crud.js";
import { assertOwned } from "../ownership.js";
import {
  assertNotPlannerOwned,
  enrichItemsWithPeriods,
  getSavingsSubcategoryId,
  validateLinkedAccount,
  validateMemberOwnership,
  validateSubcategoryNotPlannerLocked,
  validateSubcategoryOwnership,
} from "./shared.js";
import {
  confirmTierItem,
  createTierItem,
  deleteTierItem,
  updateTierItem,
  type TierSpec,
} from "./tier-mutations.js";

// ─── Discretionary items ─────────────────────────────────────────────────────

const DISCRETIONARY: TierSpec<"discretionaryItem"> = {
  model: "discretionaryItem",
  itemType: "discretionary_item",
};
const LABEL = "Discretionary item";
const withLinkedAccount = {
  include: { linkedAccount: { select: { id: true, name: true, type: true } } },
} as const;

async function listWhere(householdId: string, isPlannerOwned?: false) {
  const items = await prisma.discretionaryItem.findMany({
    where: { householdId, isPlannerOwned },
    orderBy: { sortOrder: "asc" },
    ...withLinkedAccount,
  });
  return enrichItemsWithPeriods(householdId, items, "discretionary_item");
}

export async function listDiscretionary(householdId: string) {
  return listWhere(householdId);
}

/** One discretionary item as the lists return it: with its amount, periods and linked account. */
export async function getDiscretionary(householdId: string, id: string) {
  const item = await prisma.discretionaryItem.findUnique({ where: { id }, ...withLinkedAccount });
  assertOwned(item, householdId, LABEL);
  const [enriched] = await enrichItemsWithPeriods(householdId, [item!], "discretionary_item");
  return enriched!;
}

export async function listDiscretionaryStale(householdId: string) {
  return listWhere(householdId, false);
}

export async function createDiscretionary(
  householdId: string,
  data: CreateDiscretionaryItemInput,
  ctx: ActorCtx
) {
  await validateSubcategoryOwnership(householdId, data.subcategoryId, "discretionary");
  await validateSubcategoryNotPlannerLocked(householdId, data.subcategoryId);
  if (data.linkedAccountId) {
    await validateLinkedAccount(householdId, data.subcategoryId, data.linkedAccountId);
  }
  if (data.memberId) {
    await validateMemberOwnership(householdId, data.memberId);
  }
  const { amount: _amount, startDate: _startDate, endDate: _endDate, ...itemData } = data;
  const row = { ...itemData, spendType: data.spendType ?? "monthly" };
  return createTierItem(DISCRETIONARY, householdId, data, row, ctx);
}

export async function updateDiscretionary(
  householdId: string,
  id: string,
  data: UpdateDiscretionaryItemInput,
  ctx: ActorCtx
) {
  const existing = await findOwned("discretionaryItem", householdId, id, LABEL);
  assertNotPlannerOwned(existing);
  if (data.subcategoryId) {
    await validateSubcategoryOwnership(householdId, data.subcategoryId, "discretionary");
  }
  if (data.memberId) {
    await validateMemberOwnership(householdId, data.memberId);
  }

  // Validate linkedAccountId if being set
  if (data.linkedAccountId) {
    const targetSubcategoryId = data.subcategoryId ?? existing.subcategoryId ?? "";
    await validateLinkedAccount(householdId, targetSubcategoryId, data.linkedAccountId, {
      isPlannerOwned: !!existing.isPlannerOwned,
    });
  }

  // Auto-null linkedAccountId when item is moved out of Savings subcategory
  const savingsSubId = await getSavingsSubcategoryId(householdId);
  const isMovingOutOfSavings =
    data.subcategoryId != null &&
    data.subcategoryId !== savingsSubId &&
    existing.subcategoryId === savingsSubId;
  const effectiveData = isMovingOutOfSavings ? { ...data, linkedAccountId: null } : data;

  return updateTierItem(DISCRETIONARY, householdId, id, effectiveData, ctx);
}

export async function deleteDiscretionary(householdId: string, id: string, ctx: ActorCtx) {
  assertNotPlannerOwned(await findOwned("discretionaryItem", householdId, id, LABEL));
  await deleteTierItem(DISCRETIONARY, householdId, id, ctx);
}

export async function confirmDiscretionary(householdId: string, id: string, ctx: ActorCtx) {
  await findOwned("discretionaryItem", householdId, id, LABEL);
  return confirmTierItem(DISCRETIONARY, id, ctx);
}
