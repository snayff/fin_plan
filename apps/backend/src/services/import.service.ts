import { randomUUID } from "crypto";
import type { Prisma, WaterfallItemType } from "@prisma/client";
import type { WaterfallTier } from "@finplan/shared";
import { prisma } from "../config/database.js";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  isUniqueConstraintError,
} from "../utils/errors.js";
import { exportService } from "./export.service.js";
import { requireOwner } from "./authorisation.js";
import { auditEventTx, type ActorCtx } from "./audit.service.js";
import { AuditAction } from "@finplan/shared";
import {
  CURRENT_EXPORT_SCHEMA_VERSION,
  householdExportSchema,
  type HouseholdExport,
  type ImportOptions,
} from "@finplan/shared";

/**
 * Import service: validates and writes a `HouseholdExport` JSON into the
 * database. Supports two modes:
 *   - `create_new`: creates a brand new household owned by the caller
 *   - `overwrite`: wipes an existing household's data (except the caller's
 *     owner Member record) and replaces it with the import payload
 *
 * Everything runs inside a single prisma transaction for atomicity.
 */

async function assertOwner(householdId: string, userId: string) {
  await requireOwner(householdId, userId, "Only household owners can import data");
}

/**
 * Narrow the settings object to only the known HouseholdSettings fields,
 * stripping undefined values so Prisma doesn't complain.
 */
function sanitizeSettings(s: HouseholdExport["settings"]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/**
 * Build one import row, naming the row in any error it raises (an unknown
 * subcategory, say), as the row-by-row writes used to.
 */
function buildRow<T>(label: string, build: () => T): T {
  try {
    return build();
  } catch (err) {
    throw new ValidationError(
      `Failed to import ${label}: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

/**
 * Reject a payload that repeats a key the database holds unique, naming the
 * repeated key, before any batch write could fail on it without saying which.
 */
function assertUnique(label: string, keys: string[]): void {
  const seen = new Set<string>();
  for (const [idx, key] of keys.entries()) {
    if (seen.has(key)) {
      throw new ValidationError(`Failed to import ${label} '${key}' (index ${idx}): duplicate`);
    }
    seen.add(key);
  }
}

/** Write one table's rows in a single statement, skipping an empty batch. */
async function writeRows<T>(
  label: string,
  rows: T[],
  write: (rows: T[]) => Promise<unknown>
): Promise<void> {
  if (rows.length === 0) return;
  try {
    await write(rows);
  } catch (err) {
    throw new ValidationError(
      `Failed to import ${label}: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

export const importService = {
  /**
   * Synchronous validation — runs the Zod schema and also verifies the
   * schema version is not greater than the current supported version.
   * Does not touch the database.
   */
  validateImportData(data: unknown): { valid: boolean; errors?: string[] } {
    // First, peek at schemaVersion before Zod rejects it via literal()
    if (data && typeof data === "object" && "schemaVersion" in data) {
      const v = (data as { schemaVersion: unknown }).schemaVersion;
      if (typeof v === "number" && v > CURRENT_EXPORT_SCHEMA_VERSION) {
        return {
          valid: false,
          errors: [
            `Unsupported schema version ${v}. Maximum supported: ${CURRENT_EXPORT_SCHEMA_VERSION}`,
          ],
        };
      }
    }

    // Check for duplicate member names
    if (
      data &&
      typeof data === "object" &&
      "members" in data &&
      Array.isArray((data as { members: unknown }).members)
    ) {
      const members = (data as { members: Array<{ name: string }> }).members;
      const names = members.map((m) => m.name);
      const duplicates = names.filter((name, idx) => names.indexOf(name) !== idx);
      if (duplicates.length > 0) {
        return {
          valid: false,
          errors: [`Duplicate member names in import data: ${[...new Set(duplicates)].join(", ")}`],
        };
      }
    }

    const parsed = householdExportSchema.safeParse(data);
    if (!parsed.success) {
      return {
        valid: false,
        errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
      };
    }
    return { valid: true };
  },

  /**
   * Import a household export into the database.
   *
   * @param targetHouseholdId the household to overwrite (ignored for create_new)
   * @param callerUserId the authenticated user performing the import
   * @param rawData the unvalidated export payload
   * @param mode "overwrite" or "create_new"
   */
  async importHousehold(
    targetHouseholdId: string,
    callerUserId: string,
    rawData: unknown,
    mode: ImportOptions["mode"],
    ctx: ActorCtx
  ): Promise<{ success: boolean; householdId: string; backupId?: string }> {
    // Validate first — version check included
    const validation = this.validateImportData(rawData);
    if (!validation.valid) {
      throw new ValidationError(
        `Invalid import data: ${validation.errors?.join("; ") ?? "unknown error"}`
      );
    }
    const data = householdExportSchema.parse(rawData);

    let backup: { id: string } | undefined;

    // For overwrite mode, caller must be owner of the target household.
    // For create_new mode, caller is free to create a fresh household.
    if (mode === "overwrite") {
      await assertOwner(targetHouseholdId, callerUserId);

      // Auto-backup current data before overwrite
      const backupData = await exportService.buildExport(targetHouseholdId, callerUserId);
      backup = await prisma.importBackup.create({
        data: {
          householdId: targetHouseholdId,
          data: backupData as object,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      });

      // Clean up expired backups opportunistically
      await prisma.importBackup.deleteMany({
        where: { expiresAt: { lt: new Date() } },
      });
    }

    // Get caller's name for the owner Member record
    const callerUser = await prisma.user.findUnique({
      where: { id: callerUserId },
      select: { name: true },
    });
    if (!callerUser) throw new ValidationError("Caller user not found");
    const callerName = callerUser.name;

    const newHouseholdId = await prisma.$transaction(
      async (tx) => {
        let householdId: string;
        // Name of the caller's own Member record in the target household. The
        // import's member with this name is the caller, so it is not re-created.
        let callerMemberName: string;

        if (mode === "create_new") {
          const household = await tx.household.create({ data: { name: data.household.name } });
          householdId = household.id;
          try {
            await tx.member.create({
              data: {
                householdId,
                userId: callerUserId,
                name: callerName,
                role: "owner",
              },
            });
            callerMemberName = callerName;
          } catch (err: unknown) {
            if (isUniqueConstraintError(err)) {
              throw new ConflictError("A member with that name already exists in this household");
            }
            throw err;
          }
        } else {
          householdId = targetHouseholdId;
          await tx.household.update({
            where: { id: householdId },
            data: { name: data.household.name },
          });

          // Purge household-scoped history and session state first. These
          // models don't reference waterfall items via FK, so order within
          // this group is unimportant — but they must be deleted before we
          // start wiping waterfall items so nothing is left dangling.
          await tx.auditLog.deleteMany({ where: { householdId } });
          await tx.snapshot.deleteMany({ where: { householdId } });
          await tx.householdInvite.deleteMany({ where: { householdId } });
          await tx.reviewSession.deleteMany({ where: { householdId } });

          // Purge amount periods and history — both are household-scoped.
          await tx.itemAmountPeriod.deleteMany({ where: { householdId } });
          await tx.waterfallHistory.deleteMany({ where: { householdId } });

          await tx.incomeSource.deleteMany({ where: { householdId } });
          await tx.committedItem.deleteMany({ where: { householdId } });
          await tx.discretionaryItem.deleteMany({ where: { householdId } });

          // Assets & accounts — balances cascade via onDelete: Cascade on FK
          await tx.asset.deleteMany({ where: { householdId } });
          await tx.account.deleteMany({ where: { householdId } });

          await tx.purchaseItem.deleteMany({ where: { householdId } });
          await tx.plannerYearBudget.deleteMany({ where: { householdId } });

          // Gift data: allocations → events → people → settings (respect FK order)
          await tx.giftAllocation.deleteMany({ where: { householdId } });
          await tx.giftEvent.deleteMany({ where: { householdId } });
          await tx.giftPerson.deleteMany({ where: { householdId } });
          await tx.giftPlannerSettings.deleteMany({ where: { householdId } });

          // Subcategories are referenced by waterfall items (already deleted) — safe now
          await tx.subcategory.deleteMany({ where: { householdId } });

          // Remove settings so we can re-create cleanly via upsert below
          // (HouseholdSettings has no cascade in the schema)
          // Using deleteMany to avoid errors if the row is missing
          await tx.householdSettings.deleteMany({ where: { householdId } });

          // Delete all non-caller members; preserve caller's owner Member record
          await tx.member.deleteMany({
            where: { householdId, NOT: { userId: callerUserId } },
          });
          // The caller's member name can differ from their account name (a
          // renamed account keeps its member profile's name), and it is the
          // member name that an export lists and that must stay unique.
          const callerMember = await tx.member.findFirst({
            where: { householdId, userId: callerUserId },
            select: { name: true },
          });
          callerMemberName = callerMember?.name ?? callerName;
        }

        // Rows are built and checked first, then each table is written with
        // one createMany. Ids are generated here so child rows can name their
        // parent without reading the inserted rows back. Anything a single row
        // can get wrong (an unknown subcategory, person or event, a duplicate
        // key) is caught while building, so its error still names the row.

        // === IMPORT MEMBERS ===
        // Skip importing the member that is the caller — they already exist as
        // the owner Member record.
        const membersToImport = data.members.filter((m) => m.name !== callerMemberName);
        if (membersToImport.length > 0) {
          try {
            await tx.member.createMany({
              data: membersToImport.map((m) => ({
                householdId,
                userId: null,
                name: m.name,
                // Demote duplicate owners so we only ever have one per household
                role: m.role === "owner" ? ("member" as const) : m.role,
                dateOfBirth: m.dateOfBirth ? new Date(m.dateOfBirth) : null,
                retirementYear: m.retirementYear ?? null,
              })),
            });
          } catch (err: unknown) {
            if (isUniqueConstraintError(err)) {
              throw new ConflictError("A member with that name already exists in this household");
            }
            throw err;
          }
        }

        // Re-read all members to build a name lookup map. Asset/account owner
        // references use Member.id — no need to filter to linked members.
        const allMembers = await tx.member.findMany({ where: { householdId } });
        const memberIdByName = new Map<string, string>();
        for (const m of allMembers) {
          memberIdByName.set(m.name, m.id);
        }
        const ownerId = (ownerName: string | null | undefined) =>
          ownerName ? (memberIdByName.get(ownerName) ?? null) : null;

        // === IMPORT SETTINGS ===
        await tx.householdSettings.upsert({
          where: { householdId },
          create: { householdId, ...sanitizeSettings(data.settings) },
          update: sanitizeSettings(data.settings),
        });

        // === IMPORT SUBCATEGORIES ===
        assertUnique(
          "subcategory",
          data.subcategories.map((s) => `${s.tier}:${s.name}`)
        );
        const subIdByTierAndName = new Map<string, string>();
        const subcategoryRows = data.subcategories.map((s) => {
          const id = randomUUID();
          subIdByTierAndName.set(`${s.tier}:${s.name}`, id);
          return {
            id,
            householdId,
            tier: s.tier,
            name: s.name,
            sortOrder: s.sortOrder,
            isLocked: s.isLocked,
            isDefault: s.isDefault,
          };
        });
        await writeRows("subcategories", subcategoryRows, (rows) =>
          tx.subcategory.createMany({ data: rows })
        );

        function lookupSub(tier: WaterfallTier, name: string): string {
          const id = subIdByTierAndName.get(`${tier}:${name}`);
          if (!id) throw new ValidationError(`Unknown subcategory: ${tier}:${name}`);
          return id;
        }

        // === WATERFALL ITEMS AND THEIR AMOUNT PERIODS ===
        const periodRows: Prisma.ItemAmountPeriodCreateManyInput[] = [];
        function addPeriods(
          itemType: WaterfallItemType,
          itemId: string,
          periods: HouseholdExport["incomeSources"][number]["periods"]
        ) {
          for (const p of periods) {
            periodRows.push({
              householdId,
              itemType,
              itemId,
              startDate: new Date(p.startDate),
              endDate: p.endDate ? new Date(p.endDate) : null,
              amount: p.amount,
              dueDate: p.dueDate ? new Date(p.dueDate) : null,
            });
          }
        }

        const incomeNameToId = new Map<string, string>();
        const incomeRows = data.incomeSources.map((i, idx) =>
          buildRow(`income source '${i.name}' (index ${idx})`, () => {
            const id = randomUUID();
            const row = {
              id,
              householdId,
              subcategoryId: lookupSub("income", i.subcategoryName),
              name: i.name,
              frequency: i.frequency,
              incomeType: i.incomeType,
              dueDate: i.dueDate,
              memberId: ownerId(i.ownerName),
              sortOrder: i.sortOrder,
              lastReviewedAt: new Date(i.lastReviewedAt),
              notes: i.notes ?? null,
            };
            incomeNameToId.set(i.name, id);
            addPeriods("income_source", id, i.periods);
            return row;
          })
        );

        const committedNameToId = new Map<string, string>();
        const committedRows = data.committedItems.map((i, idx) =>
          buildRow(`committed item '${i.name}' (index ${idx})`, () => {
            const id = randomUUID();
            const row = {
              id,
              householdId,
              subcategoryId: lookupSub("committed", i.subcategoryName),
              name: i.name,
              spendType: i.spendType,
              notes: i.notes ?? null,
              memberId: ownerId(i.ownerName),
              dueDate: i.dueDate,
              sortOrder: i.sortOrder,
              lastReviewedAt: new Date(i.lastReviewedAt),
            };
            committedNameToId.set(i.name, id);
            addPeriods("committed_item", id, i.periods);
            return row;
          })
        );

        const discretionaryNameToId = new Map<string, string>();
        const discretionaryRows = data.discretionaryItems.map((i, idx) =>
          buildRow(`discretionary item '${i.name}' (index ${idx})`, () => {
            const id = randomUUID();
            const row = {
              id,
              householdId,
              subcategoryId: lookupSub("discretionary", i.subcategoryName),
              name: i.name,
              spendType: i.spendType,
              notes: i.notes ?? null,
              memberId: ownerId(i.ownerName),
              dueDate: i.dueDate,
              sortOrder: i.sortOrder,
              lastReviewedAt: new Date(i.lastReviewedAt),
            };
            discretionaryNameToId.set(i.name, id);
            addPeriods("discretionary_item", id, i.periods);
            return row;
          })
        );

        await writeRows("income sources", incomeRows, (rows) =>
          tx.incomeSource.createMany({ data: rows })
        );
        await writeRows("committed items", committedRows, (rows) =>
          tx.committedItem.createMany({ data: rows })
        );
        await writeRows("discretionary items", discretionaryRows, (rows) =>
          tx.discretionaryItem.createMany({ data: rows })
        );
        await writeRows("amount periods", periodRows, (rows) =>
          tx.itemAmountPeriod.createMany({ data: rows })
        );

        // === WATERFALL HISTORY ===
        const historyRows = data.waterfallHistory.map((h, idx) => {
          const itemMap =
            h.itemType === "income_source"
              ? incomeNameToId
              : h.itemType === "committed_item"
                ? committedNameToId
                : discretionaryNameToId;
          const itemId = itemMap.get(h.itemName);
          if (!itemId) {
            throw new ValidationError(
              `Failed to import waterfall history entry (index ${idx}): no matching item '${h.itemName}' of type '${h.itemType}'`
            );
          }
          return {
            householdId,
            itemType: h.itemType,
            itemId,
            value: h.value,
            recordedAt: new Date(h.recordedAt),
          };
        });
        await writeRows("waterfall history", historyRows, (rows) =>
          tx.waterfallHistory.createMany({ data: rows })
        );

        // === ASSETS ===
        const assetBalanceRows: Prisma.AssetBalanceCreateManyInput[] = [];
        const assetRows = data.assets.map((a) => {
          const id = randomUUID();
          for (const b of a.balances) {
            assetBalanceRows.push({
              assetId: id,
              value: b.value,
              date: new Date(b.date),
              note: b.note ?? null,
            });
          }
          return {
            id,
            householdId,
            name: a.name,
            type: a.type,
            memberId: ownerId(a.ownerName),
            growthRatePct: a.growthRatePct ?? null,
            lastReviewedAt: a.lastReviewedAt ? new Date(a.lastReviewedAt) : null,
          };
        });
        await writeRows("assets", assetRows, (rows) => tx.asset.createMany({ data: rows }));
        await writeRows("asset balances", assetBalanceRows, (rows) =>
          tx.assetBalance.createMany({ data: rows })
        );

        // === ACCOUNTS ===
        const accountBalanceRows: Prisma.AccountBalanceCreateManyInput[] = [];
        const accountRows = data.accounts.map((a) => {
          const id = randomUUID();
          for (const b of a.balances) {
            accountBalanceRows.push({
              accountId: id,
              value: b.value,
              date: new Date(b.date),
              note: b.note ?? null,
            });
          }
          return {
            id,
            householdId,
            name: a.name,
            type: a.type,
            memberId: ownerId(a.ownerName),
            growthRatePct: a.growthRatePct ?? null,
            isCashflowLinked: a.isCashflowLinked ?? false,
            isISA: a.isISA ?? false,
            isaYearContribution: a.isaYearContribution ?? null,
            lastReviewedAt: a.lastReviewedAt ? new Date(a.lastReviewedAt) : null,
          };
        });
        await writeRows("accounts", accountRows, (rows) => tx.account.createMany({ data: rows }));
        await writeRows("account balances", accountBalanceRows, (rows) =>
          tx.accountBalance.createMany({ data: rows })
        );

        // === PURCHASE ITEMS ===
        await writeRows(
          "purchase items",
          data.purchaseItems.map((p) => ({
            householdId,
            yearAdded: p.yearAdded,
            name: p.name,
            estimatedCost: p.estimatedCost,
            priority: p.priority,
            scheduledThisYear: p.scheduledThisYear,
            fundingSources: p.fundingSources,
            // Account IDs aren't portable across imports; leave unset
            fundingAccountId: null,
            status: p.status,
            reason: p.reason ?? null,
            comment: p.comment ?? null,
          })),
          (rows) => tx.purchaseItem.createMany({ data: rows })
        );

        // === PLANNER YEAR BUDGETS ===
        assertUnique(
          "planner year budget for year",
          data.plannerYearBudgets.map((b) => String(b.year))
        );
        await writeRows(
          "planner year budgets",
          data.plannerYearBudgets.map((b) => ({
            householdId,
            year: b.year,
            purchaseBudget: b.purchaseBudget,
            giftBudget: b.giftBudget,
          })),
          (rows) => tx.plannerYearBudget.createMany({ data: rows })
        );

        // === GIFT PLANNER SETTINGS ===
        if (data.gifts) {
          await tx.giftPlannerSettings.upsert({
            where: { householdId },
            create: {
              householdId,
              mode: data.gifts.settings.mode,
              syncedDiscretionaryItemId: data.gifts.settings.syncedDiscretionaryItemId,
            },
            update: {
              mode: data.gifts.settings.mode,
              syncedDiscretionaryItemId: data.gifts.settings.syncedDiscretionaryItemId,
            },
          });

          // === GIFT PEOPLE AND EVENTS ===
          assertUnique(
            "gift person",
            data.gifts.people.map((gp) => gp.name)
          );
          assertUnique(
            "gift event",
            data.gifts.events.map((ge) => ge.name)
          );
          const giftPersonNameToId = new Map<string, string>();
          const personRows = data.gifts.people.map((gp) => {
            const id = randomUUID();
            giftPersonNameToId.set(gp.name, id);
            return {
              id,
              householdId,
              name: gp.name,
              notes: gp.notes ?? null,
              sortOrder: gp.sortOrder,
            };
          });
          const giftEventNameToId = new Map<string, string>();
          const eventRows = data.gifts.events.map((ge) => {
            const id = randomUUID();
            giftEventNameToId.set(ge.name, id);
            return {
              id,
              householdId,
              name: ge.name,
              dateType: ge.dateType,
              dateMonth: ge.dateMonth ?? null,
              dateDay: ge.dateDay ?? null,
              isLocked: ge.isLocked,
              sortOrder: ge.sortOrder,
            };
          });

          // === GIFT ALLOCATIONS ===
          const allocationRows = data.gifts.allocations.map((ga, idx) => {
            const personId = giftPersonNameToId.get(ga.personName);
            const eventId = giftEventNameToId.get(ga.eventName);
            if (!personId) {
              throw new ValidationError(
                `Failed to import gift allocation (index ${idx}): unknown person '${ga.personName}'`
              );
            }
            if (!eventId) {
              throw new ValidationError(
                `Failed to import gift allocation (index ${idx}): unknown event '${ga.eventName}'`
              );
            }
            return {
              householdId,
              giftPersonId: personId,
              giftEventId: eventId,
              year: ga.year,
              planned: ga.planned,
              spent: ga.spent ?? null,
              status: ga.status,
              notes: ga.notes ?? null,
              dateMonth: ga.dateMonth ?? null,
              dateDay: ga.dateDay ?? null,
            };
          });
          assertUnique(
            "gift allocation",
            data.gifts.allocations.map((ga) => `${ga.personName} / ${ga.eventName} / ${ga.year}`)
          );

          await writeRows("gift people", personRows, (rows) =>
            tx.giftPerson.createMany({ data: rows })
          );
          await writeRows("gift events", eventRows, (rows) =>
            tx.giftEvent.createMany({ data: rows })
          );
          await writeRows("gift allocations", allocationRows, (rows) =>
            tx.giftAllocation.createMany({ data: rows })
          );
        }

        // Write single IMPORT_DATA audit row with counts
        // durable: committed atomically with the surrounding $transaction
        await auditEventTx(tx, {
          householdId,
          actorId: ctx.actorId,
          actorName: ctx.actorName,
          ipAddress: ctx.ipAddress,
          userAgent: ctx.userAgent,
          action: AuditAction.IMPORT_DATA,
          resource: "household",
          resourceId: householdId,
          metadata: {
            counts: {
              incomeSources: data.incomeSources.length,
              committedItems: data.committedItems.length,
              discretionaryItems: data.discretionaryItems.length,
              assets: data.assets?.length ?? 0,
              accounts: data.accounts?.length ?? 0,
              members: data.members.length,
              giftPeople: data.gifts?.people.length ?? 0,
              giftEvents: data.gifts?.events.length ?? 0,
              giftAllocations: data.gifts?.allocations.length ?? 0,
            },
          },
        });

        return householdId;
      },
      { timeout: 30_000 }
    );

    return {
      success: true,
      householdId: newHouseholdId,
      backupId: mode === "overwrite" ? backup?.id : undefined,
    };
  },

  async restoreFromBackup(
    householdId: string,
    callerUserId: string,
    backupId: string,
    ctx: ActorCtx
  ): Promise<{ success: boolean; householdId: string }> {
    await assertOwner(householdId, callerUserId);

    const backupRecord = await prisma.importBackup.findUnique({ where: { id: backupId } });
    if (!backupRecord || backupRecord.householdId !== householdId) {
      throw new NotFoundError("Backup not found");
    }
    if (backupRecord.expiresAt < new Date()) {
      throw new ValidationError("Backup has expired");
    }

    // Import the backup data as an overwrite (this will create its own backup of
    // current state). Pass the actor ctx so the restore-overwrite is audited (#123).
    const result = await this.importHousehold(
      householdId,
      callerUserId,
      backupRecord.data,
      "overwrite",
      ctx
    );

    // Delete the used backup
    await prisma.importBackup.delete({ where: { id: backupId } });

    return { success: true, householdId: result.householdId };
  },
};
