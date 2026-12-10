import { mock, type Mock } from "bun:test";
import type { Prisma } from "@prisma/client";

/**
 * A Prisma client mock typed against the generated client.
 *
 * Every model delegate is derived from `Prisma.TypeMap`, so:
 * - a model that no longer exists, or a misspelt one, fails type-check;
 * - each method's arguments are the real Prisma args (`args.where.id` is typed);
 * - the value a test resolves must have the model's real field names and types.
 *
 * Resolved values are deep-partial: a fixture only spells out the fields the
 * code under test reads, but every field it does spell out is checked. Loaded
 * relations (`include`) and relation counts (`_count`) are allowed on any row.
 */

type Models = Prisma.TypeMap["model"];
type ModelName = keyof Models & string;
type Payload<M extends ModelName> = Models[M]["payload"];
type Args<
  M extends ModelName,
  Op extends keyof Models[M]["operations"],
> = Models[M]["operations"][Op] extends {
  args: infer A;
}
  ? A
  : never;

/** A row as the database could return it: scalars, plus any loaded relations. */
export type Row<P> = P extends { scalars: infer S; objects: infer O }
  ? S & { [K in keyof O]?: RelationRow<O[K]> } & { _count?: { [K in keyof O]?: number } }
  : never;
type RelationRow<R> = R extends readonly (infer E)[] ? Row<E>[] : R extends null ? null : Row<R>;

type Leaf = Date | string | number | boolean | bigint | symbol | null | undefined | Uint8Array;

/** Deep-partial: a fixture may leave fields out, but the fields it has must match. */
export type Fixture<T> = T extends Leaf
  ? T
  : T extends readonly (infer E)[]
    ? Fixture<E>[]
    : { [K in keyof T]?: Fixture<T[K]> };

/** A fixture row for a model, e.g. `ModelFixture<"User">`. */
export type ModelFixture<M extends ModelName> = Fixture<Row<Payload<M>>>;

/** A complete row (every scalar present), plus any relations a fixture adds. */
export type FullModelFixture<M extends ModelName> = Payload<M>["scalars"] & ModelFixture<M>;

type Scalars<M extends ModelName> = Payload<M>["scalars"];
type AggregateFixture<M extends ModelName> = {
  _count?: number | { [K in keyof Scalars<M> | "_all"]?: number };
  _sum?: { [K in keyof Scalars<M>]?: number | null };
  _avg?: { [K in keyof Scalars<M>]?: number | null };
  _min?: { [K in keyof Scalars<M>]?: Scalars<M>[K] | null };
  _max?: { [K in keyof Scalars<M>]?: Scalars<M>[K] | null };
};

type Method<A, R> = Mock<(args: A) => Promise<R>>;

export type ModelDelegateMock<M extends ModelName> = {
  findUnique: Method<Args<M, "findUnique">, ModelFixture<M> | null>;
  findFirst: Method<Args<M, "findFirst">, ModelFixture<M> | null>;
  findMany: Method<Args<M, "findMany">, ModelFixture<M>[]>;
  create: Method<Args<M, "create">, ModelFixture<M>>;
  createMany: Method<Args<M, "createMany">, Prisma.BatchPayload>;
  update: Method<Args<M, "update">, ModelFixture<M>>;
  upsert: Method<Args<M, "upsert">, ModelFixture<M>>;
  updateMany: Method<Args<M, "updateMany">, Prisma.BatchPayload>;
  delete: Method<Args<M, "delete">, ModelFixture<M>>;
  deleteMany: Method<Args<M, "deleteMany">, Prisma.BatchPayload>;
  count: Method<Args<M, "count">, number>;
  aggregate: Method<Args<M, "aggregate">, AggregateFixture<M>>;
  groupBy: Method<Args<M, "groupBy">, (Fixture<Scalars<M>> & AggregateFixture<M>)[]>;
};

/** Every model delegate, keyed as on the client (`prisma.incomeSource`). */
type DelegatesMock = { [M in ModelName as Uncapitalize<M>]: ModelDelegateMock<M> };

export type PrismaMock = DelegatesMock & {
  /** Interactive transactions only: the callback receives the mock itself. */
  $transaction: Mock<
    (
      fn: (tx: PrismaMock) => Promise<unknown>,
      options?: {
        maxWait?: number;
        timeout?: number;
        isolationLevel?: Prisma.TransactionIsolationLevel;
      }
    ) => Promise<unknown>
  >;
  $queryRaw: Mock<
    (query: TemplateStringsArray | Prisma.Sql, ...values: unknown[]) => Promise<unknown>
  >;
  $executeRaw: Mock<
    (query: TemplateStringsArray | Prisma.Sql, ...values: unknown[]) => Promise<number>
  >;
  $disconnect: Mock<() => Promise<void>>;
};

const METHODS = [
  "findUnique",
  "findFirst",
  "findMany",
  "create",
  "createMany",
  "update",
  "upsert",
  "updateMany",
  "delete",
  "deleteMany",
  "count",
  "aggregate",
  "groupBy",
] as const satisfies readonly (keyof ModelDelegateMock<ModelName>)[];

const MODELS = [
  "user",
  "household",
  "member",
  "householdInvite",
  "auditLog",
  "refreshToken",
  "revokedAccessToken",
  "householdSettings",
  "subcategory",
  "incomeSource",
  "committedItem",
  "discretionaryItem",
  "waterfallHistory",
  "itemAmountPeriod",
  "asset",
  "assetBalance",
  "account",
  "accountBalance",
  "purchaseItem",
  "plannerYearBudget",
  "giftPlannerSettings",
  "giftPerson",
  "giftEvent",
  "giftAllocation",
  "giftRolloverDismissal",
  "snapshot",
  "importBackup",
  "reviewSession",
] as const satisfies readonly (keyof DelegatesMock)[];

// Fails type-check if a model is added to the schema but not to MODELS.
type MissingModels = Exclude<keyof DelegatesMock, (typeof MODELS)[number]>;
const _allModelsListed: [MissingModels] extends [never] ? true : MissingModels = true;
void _allModelsListed;

// The one place the mock's runtime shape meets its static type: bun's mock()
// has no knowledge of Prisma, so each method is created untyped and the object
// is asserted to the typed delegate shape above.
function buildDelegates(): DelegatesMock {
  const delegates: Record<string, Record<string, unknown>> = {};
  for (const model of MODELS) {
    delegates[model] = Object.fromEntries(METHODS.map((method) => [method, mock()]));
  }
  return delegates as unknown as DelegatesMock;
}

function runInTransaction(fn: (tx: PrismaMock) => Promise<unknown>): Promise<unknown> {
  return fn(prismaMock);
}

export const prismaMock: PrismaMock = {
  ...buildDelegates(),
  $transaction: mock(runInTransaction),
  $queryRaw: mock(() => Promise.resolve([] as unknown)),
  $executeRaw: mock(() => Promise.resolve(0)),
  $disconnect: mock(() => Promise.resolve()),
};

/** Minimal shape of a bun mock we need to reset. */
type Resettable = { mockReset: () => void };

function isResettable(value: unknown): value is Resettable {
  return (
    typeof value === "function" && "mockReset" in value && typeof value.mockReset === "function"
  );
}

/** Reset all mocks on the prisma mock object */
export function resetPrismaMocks() {
  for (const value of Object.values(prismaMock)) {
    if (isResettable(value)) {
      value.mockReset();
    } else if (typeof value === "object" && value !== null) {
      for (const fn of Object.values(value)) {
        if (isResettable(fn)) {
          fn.mockReset();
        }
      }
    }
  }
  // Restore $transaction default behavior
  prismaMock.$transaction.mockImplementation(runInTransaction);
}
