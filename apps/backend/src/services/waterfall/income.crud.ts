import { prisma } from "../../config/database.js";
import type { ActorCtx } from "../audit.service.js";
import type { CreateIncomeSourceInput, UpdateIncomeSourceInput } from "@finplan/shared";
import { findOwned } from "../crud.js";
import { subcategoryService } from "../subcategory.service.js";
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

// ─── Income sources ──────────────────────────────────────────────────────────

const INCOME: TierSpec<"incomeSource"> = { model: "incomeSource", itemType: "income_source" };
const LABEL = "Income source";

export async function listIncome(householdId: string) {
  const items = await prisma.incomeSource.findMany({
    where: { householdId },
    orderBy: { sortOrder: "asc" },
  });
  return enrichItemsWithPeriods(householdId, items, "income_source");
}

/** One income source as the list returns it: with its amount and periods. */
export async function getIncome(householdId: string, id: string) {
  const item = await findOwned("incomeSource", householdId, id, LABEL);
  const [enriched] = await enrichItemsWithPeriods(householdId, [item], "income_source");
  return enriched!;
}

async function validateRefs(householdId: string, data: UpdateIncomeSourceInput) {
  if (data.subcategoryId) {
    await validateSubcategoryOwnership(householdId, data.subcategoryId, "income");
  }
  if (data.memberId) {
    await validateMemberOwnership(householdId, data.memberId);
  }
}

export async function createIncome(
  householdId: string,
  data: CreateIncomeSourceInput,
  ctx: ActorCtx
) {
  const subcategoryId =
    data.subcategoryId ?? (await subcategoryService.getDefaultSubcategoryId(householdId, "income"));
  await validateRefs(householdId, data);
  const { amount: _amount, startDate: _startDate, endDate: _endDate, ...itemData } = data;
  return createTierItem(INCOME, householdId, data, { ...itemData, subcategoryId }, ctx);
}

export async function updateIncome(
  householdId: string,
  id: string,
  data: UpdateIncomeSourceInput,
  ctx: ActorCtx
) {
  await findOwned("incomeSource", householdId, id, LABEL);
  await validateRefs(householdId, data);
  return updateTierItem(INCOME, householdId, id, data, ctx);
}

export async function deleteIncome(householdId: string, id: string, ctx: ActorCtx) {
  await findOwned("incomeSource", householdId, id, LABEL);
  await deleteTierItem(INCOME, householdId, id, ctx);
}

export async function confirmIncome(householdId: string, id: string, ctx: ActorCtx) {
  await findOwned("incomeSource", householdId, id, LABEL);
  return confirmTierItem(INCOME, id, ctx);
}
