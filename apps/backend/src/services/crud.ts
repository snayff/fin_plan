import { prisma } from "../config/database.js";
import type {
  Account,
  AccountBalance,
  Asset,
  AssetBalance,
  CommittedItem,
  DiscretionaryItem,
  GiftEvent,
  GiftPerson,
  Household,
  HouseholdInvite,
  IncomeSource,
  Member,
  Prisma,
  PrismaClient,
} from "@prisma/client";
import { audited } from "./audit.service.js";
import type { ActorCtx } from "./audit.service.js";
import { assertOwned } from "./ownership.js";

/**
 * Audited single-row CRUD shared by the services: household-scoped lookup with
 * not-found masking, and `audited()` create / update / delete / confirm. Each
 * service keeps its own rules and calls these for the scaffolding.
 */

/** The rows these helpers handle, by Prisma model name. */
type Rows = {
  incomeSource: IncomeSource;
  committedItem: CommittedItem;
  discretionaryItem: DiscretionaryItem;
  asset: Asset;
  account: Account;
  assetBalance: AssetBalance;
  accountBalance: AccountBalance;
  giftPerson: GiftPerson;
  giftEvent: GiftEvent;
  household: Household;
  householdInvite: HouseholdInvite;
  member: Member;
};
export type CrudModel = keyof Rows;
export type RowOf<M extends CrudModel> = Rows[M];

/** Models whose rows carry their own householdId. */
type OwnedModel = {
  [M in CrudModel]: Rows[M] extends { householdId: string } ? M : never;
}[CrudModel];

/** The slice of a Prisma model delegate these helpers use. */
interface Table<R> {
  findUnique(args: { where: { id: string } }): Promise<R | null>;
  update(args: { where: { id: string }; data: object }): Promise<R>;
  delete(args: { where: { id: string } }): Promise<R>;
}

function table<M extends CrudModel>(db: PrismaClient, model: M): Table<Rows[M]> {
  return db[model] as unknown as Table<Rows[M]>;
}

type Before = Record<string, unknown> | null;
type Tx = PrismaClient;

/** Who acted, and the audit action and resource the change is recorded under. */
export type AuditTarget = { ctx: ActorCtx; action: string; resource: string };

/**
 * Load a household's row by id. A missing row and another household's row both
 * throw the same `NotFoundError("<label> not found")`, so callers learn nothing
 * about other households' data.
 */
export async function findOwned<M extends OwnedModel>(
  model: M,
  householdId: string,
  id: string,
  label: string
): Promise<Rows[M]> {
  const row = await table(prisma, model).findUnique({ where: { id } });
  assertOwned(row as { householdId: string } | null, householdId, label);
  return row!;
}

/** The row as it stands, read inside the audited transaction for the diff. */
function fetchRow(model: CrudModel, id: string) {
  return (tx: Tx) => table(tx, model).findUnique({ where: { id } }) as Promise<Before>;
}

/**
 * Audited create: no before state, and the audit row names the created row
 * unless `resourceId` names another (e.g. the parent of a created child row).
 */
export function auditedCreate<T extends { id: string }>(
  target: AuditTarget & { resourceId?: string },
  mutation: (tx: Tx) => Promise<T>
): Promise<T> {
  return audited({
    db: prisma,
    ...target,
    resourceId: target.resourceId ?? ((created: T) => created.id),
    beforeFetch: async () => null,
    mutation,
  });
}

/**
 * Audited change to one row: the audit diffs the row before the change against
 * the mutation's result. Pass the update's `data`, or a mutation for more than a
 * plain update; `before` replaces the default before-state read.
 */
export function auditedUpdate<M extends CrudModel>(
  model: M,
  id: string,
  target: AuditTarget,
  data: Prisma.Args<PrismaClient[M], "update">["data"]
): Promise<Rows[M]>;
export function auditedUpdate<M extends CrudModel, T>(
  model: M,
  id: string,
  target: AuditTarget,
  mutation: (tx: Tx) => Promise<T>,
  before?: (tx: Tx) => Promise<Before>
): Promise<T>;
export function auditedUpdate<M extends CrudModel>(
  model: M,
  id: string,
  target: AuditTarget,
  change: unknown,
  before: (tx: Tx) => Promise<Before> = fetchRow(model, id)
): Promise<unknown> {
  return audited({
    db: prisma,
    ...target,
    resourceId: id,
    beforeFetch: before,
    mutation: (tx) =>
      typeof change === "function"
        ? (change as (tx: Tx) => Promise<unknown>)(tx)
        : table(tx, model).update({ where: { id }, data: change as object }),
  });
}

/**
 * Audited delete of one row. The audit records the removed fields unless
 * `deletes` is false. `mutation` replaces the plain delete, e.g. to remove
 * dependent rows first.
 */
export function auditedDelete<M extends CrudModel>(
  model: M,
  id: string,
  target: AuditTarget,
  opts: { mutation?: (tx: Tx) => Promise<unknown>; deletes?: boolean } = {}
): Promise<unknown> {
  return audited({
    db: prisma,
    ...target,
    resourceId: id,
    beforeFetch: fetchRow(model, id),
    mutation: opts.mutation ?? ((tx) => table(tx, model).delete({ where: { id } })),
    deletes: opts.deletes ?? true,
  });
}

/** Audited "still accurate" confirmation: stamps the row's lastReviewedAt. */
export function confirmReviewed<M extends CrudModel>(
  model: M,
  id: string,
  target: AuditTarget
): Promise<Rows[M]> {
  return auditedUpdate(
    model,
    id,
    target,
    (tx) => table(tx, model).update({ where: { id }, data: { lastReviewedAt: new Date() } }),
    async () => null
  );
}
