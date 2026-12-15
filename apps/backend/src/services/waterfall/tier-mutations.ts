import { AuditAction } from "@finplan/shared";
import type { PrismaClient } from "@prisma/client";
import type { ActorCtx } from "../audit.service.js";
import { periodService } from "../period.service.js";
import { auditedCreate, auditedDelete, auditedUpdate, confirmReviewed } from "../crud.js";
import type { RowOf } from "../crud.js";
import { createInitialPeriod, openingPeriod } from "./shared.js";

/**
 * The create / update / delete / confirm steps the three waterfall tiers share.
 * Each tier module does its own validation, then calls these.
 */

type TierModel = "incomeSource" | "committedItem" | "discretionaryItem";

/** A tier's model and item type; its audit resource and actions follow from the item type. */
export interface TierSpec<M extends TierModel> {
  model: M;
  itemType: "income_source" | "committed_item" | "discretionary_item";
}

/** e.g. income_source → resource "income-source", action "CREATE_INCOME_SOURCE". */
function target<M extends TierModel>(spec: TierSpec<M>, verb: string, ctx: ActorCtx) {
  return {
    ctx,
    action: verb ? `${verb}_${spec.itemType.toUpperCase()}` : AuditAction.CONFIRM_WATERFALL_ITEM,
    resource: spec.itemType.replace("_", "-"),
  };
}

/** The slice of a tier's model delegate these steps use. */
interface TierTable<R> {
  create(args: { data: object }): Promise<R>;
  update(args: { where: { id: string }; data: object }): Promise<R>;
  delete(args: { where: { id: string } }): Promise<R>;
  findUnique(args: { where: { id: string } }): Promise<R | null>;
}

function tierTable<M extends TierModel>(tx: PrismaClient, spec: TierSpec<M>) {
  return tx[spec.model] as unknown as TierTable<RowOf<M>>;
}

/**
 * Create the item and its opening amount period in one audited transaction.
 * `row` is the item's own columns; the period comes from amount, startDate and endDate.
 */
export function createTierItem<M extends TierModel>(
  spec: TierSpec<M>,
  householdId: string,
  data: { amount: number; startDate?: Date; endDate?: Date },
  row: object,
  ctx: ActorCtx
): Promise<RowOf<M>> {
  return auditedCreate(target(spec, "CREATE", ctx), async (tx) => {
    const item = await tierTable(tx, spec).create({
      data: { ...row, householdId, lastReviewedAt: new Date() },
    });
    await createInitialPeriod(tx, householdId, spec.itemType, item.id, openingPeriod(data));
    return item;
  });
}

/**
 * Update the item's columns, keep its current period's due date in step, and
 * move its current amount when one is given. The audit's before state carries
 * the old amount when the amount changes.
 */
export function updateTierItem<M extends TierModel>(
  spec: TierSpec<M>,
  householdId: string,
  id: string,
  data: { amount?: number; dueDate?: Date | null },
  ctx: ActorCtx
): Promise<RowOf<M> & { amount?: number }> {
  const { amount, ...itemData } = data;
  const { itemType } = spec;
  return auditedUpdate(
    spec.model,
    id,
    target(spec, "UPDATE", ctx),
    async (tx) => {
      const updated = await tierTable(tx, spec).update({
        where: { id },
        data: { ...itemData, lastReviewedAt: new Date() },
      });
      if (itemData.dueDate instanceof Date) {
        await periodService.syncCurrentDueDate(tx, householdId, itemType, id, itemData.dueDate);
      }
      if (amount === undefined) return updated;
      await periodService.setCurrentAmount(tx, householdId, itemType, id, amount);
      return { ...updated, amount };
    },
    async (tx) => {
      const row = await tierTable(tx, spec).findUnique({ where: { id } });
      if (!row) return null;
      const before: Record<string, unknown> = { ...row };
      if (amount !== undefined) {
        before.amount = await periodService.getCurrentAmount(tx, householdId, itemType, id);
      }
      return before;
    }
  );
}

/** Delete the item and its periods, which reference it with no foreign key and would orphan. */
export async function deleteTierItem<M extends TierModel>(
  spec: TierSpec<M>,
  householdId: string,
  id: string,
  ctx: ActorCtx
): Promise<void> {
  await auditedDelete(spec.model, id, target(spec, "DELETE", ctx), {
    mutation: async (tx) => {
      await tx.itemAmountPeriod.deleteMany({
        where: { householdId, itemType: spec.itemType, itemId: id },
      });
      return tierTable(tx, spec).delete({ where: { id } });
    },
  });
}

/** Mark the item reviewed (still accurate). */
export function confirmTierItem<M extends TierModel>(spec: TierSpec<M>, id: string, ctx: ActorCtx) {
  return confirmReviewed(spec.model, id, target(spec, "", ctx));
}
