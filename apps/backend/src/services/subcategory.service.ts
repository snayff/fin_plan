import type {
  WaterfallTier,
  BatchSaveSubcategoriesInput,
  ResetSubcategoriesInput,
} from "@finplan/shared";
import type { Prisma, PrismaClient, Subcategory } from "@prisma/client";
import { AuditAction } from "@finplan/shared";
import { prisma } from "../config/database.js";
import { actorFields, auditEventTx, computeDiff } from "./audit.service.js";
import type { ActorCtx } from "./audit.service.js";
import {
  ConflictError,
  ValidationError,
  isUniqueConstraintError,
  isPrismaErrorWithCode,
} from "../utils/errors.js";

/**
 * A Prisma client or an interactive-transaction client. `seedDefaults` accepts
 * either so seeding can join a caller's transaction (e.g. createHousehold,
 * acceptInvite) and commit atomically with the household creation.
 */
type PrismaLike = PrismaClient | Prisma.TransactionClient;

/**
 * Reassign a tier's items from one subcategory to another. The three item
 * delegates share the same `updateMany` shape but their types don't unify into
 * a single callable, so branch on the tier to keep each call fully typed.
 */
async function reassignTierItems(
  db: PrismaLike,
  tier: WaterfallTier,
  householdId: string,
  fromSubcategoryId: string,
  toSubcategoryId: string
): Promise<void> {
  const where = { subcategoryId: fromSubcategoryId, householdId };
  const data = { subcategoryId: toSubcategoryId };
  if (tier === "income") {
    await db.incomeSource.updateMany({ where, data });
  } else if (tier === "committed") {
    await db.committedItem.updateMany({ where, data });
  } else {
    await db.discretionaryItem.updateMany({ where, data });
  }
}

/** Subcategory names in display order, for an audit before/after. */
function sortedNames(rows: { name: string; sortOrder: number; tier?: string }[]): string[] {
  return [...rows]
    .sort((a, b) => (a.tier ?? "").localeCompare(b.tier ?? "") || a.sortOrder - b.sortOrder)
    .map((r) => (r.tier ? `${r.tier}: ${r.name}` : r.name));
}

/** A single subcategory's item count, normalised across the three tier delegates. */
interface SubcategoryCount {
  subcategoryId: string | null;
  count: number;
}

/** Per-subcategory item counts for a tier (see reassignTierItems for the branch rationale). */
async function groupItemCountsBySubcategory(
  db: PrismaLike,
  tier: WaterfallTier,
  householdId: string
): Promise<SubcategoryCount[]> {
  if (tier === "income") {
    const groups = await db.incomeSource.groupBy({
      by: ["subcategoryId"],
      where: { householdId },
      _count: { id: true },
    });
    return groups.map((g) => ({ subcategoryId: g.subcategoryId, count: g._count.id }));
  }
  if (tier === "committed") {
    const groups = await db.committedItem.groupBy({
      by: ["subcategoryId"],
      where: { householdId },
      _count: { id: true },
    });
    return groups.map((g) => ({ subcategoryId: g.subcategoryId, count: g._count.id }));
  }
  const groups = await db.discretionaryItem.groupBy({
    by: ["subcategoryId"],
    where: { householdId },
    _count: { id: true },
  });
  return groups.map((g) => ({ subcategoryId: g.subcategoryId, count: g._count.id }));
}

const DEFAULT_SUBCATEGORIES = {
  income: [
    { name: "Salary", sortOrder: 0 },
    { name: "Dividends", sortOrder: 1 },
    { name: "Other", sortOrder: 2 },
  ],
  committed: [
    { name: "Housing", sortOrder: 0 },
    { name: "Utilities", sortOrder: 1 },
    { name: "Services", sortOrder: 2 },
    { name: "Charity", sortOrder: 3 },
    { name: "Childcare", sortOrder: 4 },
    { name: "Vehicles", sortOrder: 5 },
    { name: "Other", sortOrder: 6 },
  ],
  discretionary: [
    { name: "Food", sortOrder: 0 },
    { name: "Fun", sortOrder: 1 },
    { name: "Clothes", sortOrder: 2 },
    { name: "Gifts", sortOrder: 3, isLocked: true },
    { name: "Savings", sortOrder: 4, isLocked: true },
    { name: "Other", sortOrder: 5 },
  ],
} as const;

type DefaultSubcategoryRow = {
  householdId: string;
  tier: WaterfallTier;
  name: string;
  sortOrder: number;
  isLocked: boolean;
  isDefault: boolean;
};

/** The default subcategory rows for a household, across all three tiers. */
function defaultRows(householdId: string): DefaultSubcategoryRow[] {
  const rows: DefaultSubcategoryRow[] = [];
  for (const [tier, subs] of Object.entries(DEFAULT_SUBCATEGORIES)) {
    for (const sub of subs) {
      rows.push({
        householdId,
        tier: tier as WaterfallTier,
        name: sub.name,
        sortOrder: sub.sortOrder,
        isLocked: "isLocked" in sub ? sub.isLocked : false,
        isDefault: true,
      });
    }
  }
  return rows;
}

/** Key a subcategory by tier and name: the household-unique identity of a default. */
function tierNameKey(tier: string, name: string): string {
  return `${tier}:${name}`;
}

export const subcategoryService = {
  async seedDefaults(householdId: string, db: PrismaLike = prisma) {
    await db.subcategory.createMany({ data: defaultRows(householdId), skipDuplicates: true });
  },

  async ensureSubcategories(householdId: string) {
    const count = await prisma.subcategory.count({ where: { householdId } });
    if (count === 0) {
      await this.seedDefaults(householdId);
    }
  },

  /** A tier's subcategories, seeding the defaults first for a new household. */
  async listForTier(householdId: string, tier: WaterfallTier) {
    await this.ensureSubcategories(householdId);
    return this.listByTier(householdId, tier);
  },

  async listByTier(householdId: string, tier: WaterfallTier) {
    return prisma.subcategory.findMany({
      where: { householdId, tier },
      orderBy: { sortOrder: "asc" },
    });
  },

  async getDefaultSubcategoryId(householdId: string, tier: WaterfallTier): Promise<string> {
    const sub = await prisma.subcategory.findFirst({
      where: { householdId, tier, name: "Other" },
    });
    if (!sub) {
      throw new Error(`Default subcategory not found for tier "${tier}"`);
    }
    return sub.id;
  },

  async getSubcategoryIdByName(
    householdId: string,
    tier: WaterfallTier,
    name: string
  ): Promise<string | null> {
    const sub = await prisma.subcategory.findFirst({
      where: { householdId, tier, name },
    });
    return sub?.id ?? null;
  },

  async getItemCounts(householdId: string, tier: WaterfallTier): Promise<Record<string, number>> {
    const groups = await groupItemCountsBySubcategory(prisma, tier, householdId);
    const counts: Record<string, number> = {};
    for (const g of groups) {
      if (g.subcategoryId != null) counts[g.subcategoryId] = g.count;
    }
    return counts;
  },

  async batchSave(
    householdId: string,
    tier: WaterfallTier,
    input: BatchSaveSubcategoriesInput,
    ctx: ActorCtx
  ) {
    const { subcategories: desired, reassignments } = input;

    // ── Validation ────────────────────────────────────────────────────────────
    if (desired.length > 7) {
      throw new ValidationError("Maximum 7 subcategories per tier");
    }

    // Other must be present
    const otherEntry = desired.find((s) => s.name === "Other");
    if (!otherEntry) {
      throw new ValidationError("'Other' subcategory must be present in every tier");
    }

    // Other must be last by sortOrder
    const maxSort = Math.max(...desired.map((s) => s.sortOrder));
    if (otherEntry.sortOrder !== maxSort) {
      throw new ValidationError("'Other' must be last in sort order");
    }

    // No new subcategory named "Other" (case-insensitive) besides the existing one
    const otherDuplicates = desired.filter(
      (s) => s.name.toLowerCase() === "other" && s !== otherEntry
    );
    if (otherDuplicates.length > 0) {
      throw new ValidationError("The name 'Other' is reserved");
    }

    // Unique names (case-insensitive)
    const lowerNames = desired.map((s) => s.name.toLowerCase());
    if (new Set(lowerNames).size !== lowerNames.length) {
      throw new ValidationError("Subcategory names must be unique within a tier");
    }

    // Fetch current state
    const existing = await prisma.subcategory.findMany({
      where: { householdId, tier },
    });
    const existingById = new Map(existing.map((s) => [s.id, s]));

    // Check locked subcategories are not renamed or removed
    for (const ex of existing) {
      if (!ex.isLocked) continue;
      const match = desired.find((d) => d.id === ex.id);
      if (!match) {
        throw new ValidationError(`Cannot remove locked subcategory "${ex.name}"`);
      }
      if (match.name !== ex.name) {
        throw new ValidationError(`Cannot rename locked subcategory "${ex.name}"`);
      }
    }

    // Validate reassignment IDs belong to this household's tier (DB-sourced only)
    const existingIds = new Set(existing.map((s) => s.id));
    for (const r of reassignments) {
      if (!existingIds.has(r.fromSubcategoryId)) {
        throw new ValidationError(
          `Reassignment source "${r.fromSubcategoryId}" not found in household`
        );
      }
      if (!existingIds.has(r.toSubcategoryId)) {
        throw new ValidationError(`Reassignment destination "${r.toSubcategoryId}" not found`);
      }
    }

    // ── Apply in transaction ──────────────────────────────────────────────────
    await prisma.$transaction(async (tx) => {
      // 1. Reassign items from removed subcategories
      for (const r of reassignments) {
        await reassignTierItems(tx, tier, householdId, r.fromSubcategoryId, r.toSubcategoryId);
      }

      // 2. Delete removed subcategories
      const removedIds = existing
        .filter((ex) => !desired.some((d) => d.id === ex.id))
        .map((ex) => ex.id);
      for (const id of removedIds) {
        await tx.subcategory.delete({ where: { id } });
      }

      // 3. Update existing subcategories
      for (const d of desired) {
        if (d.id && existingById.has(d.id)) {
          await tx.subcategory.update({
            where: { id: d.id },
            data: { name: d.name, sortOrder: d.sortOrder },
          });
        }
      }

      // 4. Create new subcategories
      for (const d of desired) {
        if (!d.id) {
          await tx.subcategory.create({
            data: {
              householdId,
              tier,
              name: d.name,
              sortOrder: d.sortOrder,
              isLocked: false,
              isDefault: false,
            },
          });
        }
      }

      // durable: committed atomically with the surrounding $transaction
      await auditEventTx(tx, {
        ...actorFields(ctx),
        action: AuditAction.UPDATE_SUBCATEGORIES,
        resource: "subcategory",
        resourceId: tier,
        changes: [
          {
            field: "subcategories",
            before: sortedNames(existing.map(({ name, sortOrder }) => ({ name, sortOrder }))),
            after: sortedNames(desired),
          },
          ...(reassignments.length > 0
            ? [{ field: "reassignedSubcategories", after: reassignments.length }]
            : []),
        ],
      });
    });

    // The saved tier, so the caller can show the result without a second request.
    return this.listByTier(householdId, tier);
  },

  async create(householdId: string, tier: WaterfallTier, name: string, ctx: ActorCtx) {
    const trimmedName = name.trim();
    try {
      // The cap check and insert must be atomic: two concurrent creates that
      // each see 6 rows would otherwise both insert and breach the 7-per-tier
      // cap. Serializable isolation makes the re-count + insert a single
      // conflict-detected unit, so exactly one of a racing pair succeeds (#136).
      return await prisma.$transaction(
        async (tx) => {
          const existing = await tx.subcategory.count({ where: { householdId, tier } });
          if (existing >= 7) {
            throw new ValidationError("Maximum 7 subcategories per tier");
          }
          const maxSort = await tx.subcategory.aggregate({
            where: { householdId, tier },
            _max: { sortOrder: true },
          });
          const data = {
            householdId,
            tier,
            name: trimmedName,
            sortOrder: (maxSort._max.sortOrder ?? -1) + 1,
            isLocked: false,
            isDefault: false,
            lockedByPlanner: false,
          };
          const created = await tx.subcategory.create({ data });
          // Audit inside the same transaction so it commits with the row.
          await auditEventTx(tx, {
            ...actorFields(ctx),
            action: AuditAction.CREATE_SUBCATEGORY,
            resource: "subcategory",
            resourceId: created.id,
            changes: computeDiff(
              null,
              created as unknown as Record<string, unknown>,
              "subcategory"
            ),
          });
          return created;
        },
        { isolationLevel: "Serializable" }
      );
    } catch (err: unknown) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictError("A subcategory with that name already exists");
      }
      throw err;
    }
  },

  getDefaults() {
    return DEFAULT_SUBCATEGORIES;
  },

  /**
   * Restore every tier to the default subcategories.
   *
   * Item → subcategory is ON DELETE RESTRICT, so the order matters. Inside one
   * transaction:
   *   1. move items off each reassignment source onto its target;
   *   2. keep rows that already match a default (by tier + name), restoring
   *      their default attributes, and create any defaults that are missing;
   *   3. delete the remaining, now-empty, non-default rows.
   * Keeping matching rows (rather than recreating them) means items on a
   * default subcategory never need to move, there is no unique-name clash
   * between old and new rows, and planner state such as `lockedByPlanner`
   * survives the reset.
   */
  async resetToDefaults(householdId: string, input: ResetSubcategoriesInput, ctx: ActorCtx) {
    const { reassignments } = input;
    const tiers = ["income", "committed", "discretionary"] as const;

    const allExisting: Subcategory[] = await prisma.subcategory.findMany({
      where: { householdId },
    });
    const subsById = new Map(allExisting.map((s) => [s.id, s] as const));
    const defaults = defaultRows(householdId);
    const defaultKeys = new Set(defaults.map((d) => tierNameKey(d.tier, d.name)));
    const survives = (s: Subcategory) => defaultKeys.has(tierNameKey(s.tier, s.name));

    for (const r of reassignments) {
      const source = subsById.get(r.fromSubcategoryId);
      if (!source) {
        throw new ValidationError(
          `Reassignment source "${r.fromSubcategoryId}" not found in household`
        );
      }
      const target = subsById.get(r.toSubcategoryId);
      if (!target || target.tier !== source.tier || !survives(target)) {
        throw new ValidationError(
          `Reassignment target "${r.toSubcategoryId}" is not a default ${source.tier} subcategory`
        );
      }
    }

    // Any row the reset removes must be empty once reassignments are applied.
    // Surface that as a 400 up front, not a raw foreign-key failure (#136).
    const reassignmentSources = new Set(reassignments.map((r) => r.fromSubcategoryId));
    const blocking: string[] = [];
    for (const tier of tiers) {
      const groups = await groupItemCountsBySubcategory(prisma, tier, householdId);
      for (const g of groups) {
        const subId = g.subcategoryId;
        if (!subId || g.count === 0 || reassignmentSources.has(subId)) continue;
        const existing = subsById.get(subId);
        if (existing && survives(existing)) continue;
        blocking.push(existing?.name ? `${existing.name} (${subId})` : subId);
      }
    }
    if (blocking.length > 0) {
      throw new ValidationError(
        `Cannot reset: these subcategories still hold items and were not reassigned: ${blocking.join(", ")}`
      );
    }

    const existingByKey = new Map(allExisting.map((s) => [tierNameKey(s.tier, s.name), s]));
    const removeIds = allExisting.filter((s) => !survives(s)).map((s) => s.id);

    try {
      await prisma.$transaction(async (tx) => {
        // 1. Empty the reassignment sources.
        for (const r of reassignments) {
          const source = subsById.get(r.fromSubcategoryId)!;
          await reassignTierItems(
            tx,
            source.tier as WaterfallTier,
            householdId,
            r.fromSubcategoryId,
            r.toSubcategoryId
          );
        }

        // 2. Restore matching defaults in place; create the missing ones.
        const missing: DefaultSubcategoryRow[] = [];
        for (const d of defaults) {
          const existing = existingByKey.get(tierNameKey(d.tier, d.name));
          if (!existing) {
            missing.push(d);
            continue;
          }
          await tx.subcategory.update({
            where: { id: existing.id },
            data: { sortOrder: d.sortOrder, isLocked: d.isLocked, isDefault: true },
          });
        }
        if (missing.length > 0) {
          await tx.subcategory.createMany({ data: missing });
        }

        // 3. Remove the non-default rows, which now hold no items.
        if (removeIds.length > 0) {
          await tx.subcategory.deleteMany({ where: { householdId, id: { in: removeIds } } });
        }

        // durable: committed atomically with the surrounding $transaction
        await auditEventTx(tx, {
          ...actorFields(ctx),
          action: AuditAction.RESET_SUBCATEGORIES,
          resource: "subcategory",
          resourceId: householdId,
          changes: [
            {
              field: "subcategories",
              before: sortedNames(allExisting),
              after: sortedNames(defaults),
            },
            ...(reassignments.length > 0
              ? [{ field: "reassignedSubcategories", after: reassignments.length }]
              : []),
          ],
        });
      });
    } catch (err: unknown) {
      // Defence in depth: if the FK RESTRICT still trips (e.g. a concurrent
      // insert added an item after the pre-check), surface a 400 not a 500.
      if (isPrismaErrorWithCode(err, "P2003")) {
        throw new ValidationError(
          "Cannot reset: some subcategories still hold items and were not reassigned"
        );
      }
      throw err;
    }
  },
};
