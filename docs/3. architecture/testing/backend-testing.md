# Backend Testing (Layers A–D)

## Layer A — Utility / Pure Unit Tests

**When:** Testing a pure function with no external dependencies (math, dates, string manipulation, error classes).

**Files:** `apps/backend/src/utils/*.test.ts` (beside the util)

**Snippet:**

```typescript
import { describe, it, expect } from "bun:test";
import { hashPassword, verifyPassword } from "../utils/password";

describe("hashPassword", () => {
  it("produces a verifiable hash", async () => {
    const hash = await hashPassword("test-password");
    expect(await verifyPassword("test-password", hash)).toBe(true);
  });
  it("rejects wrong password", async () => {
    const hash = await hashPassword("correct");
    expect(await verifyPassword("wrong", hash)).toBe(false);
  });
});
```

---

## Layer B — Shared Schema Contract Tests

**When:** Testing Zod schemas in `packages/shared` — valid acceptance, invalid rejection, enum constraints, defaults.

**Files:** `packages/shared/src/schemas/*.test.ts` (beside the schema)

**Snippet:**

```typescript
import { describe, it, expect } from "bun:test";
import { createIncomeSourceSchema } from "./waterfall.schemas";

describe("createIncomeSourceSchema", () => {
  it("accepts valid input", () => {
    const result = createIncomeSourceSchema.safeParse({
      name: "Salary",
      amount: 5000,
      frequency: "monthly",
      dueDate: "2026-04-15",
    });
    expect(result.success).toBe(true);
  });
  it("rejects negative amount", () => {
    const result = createIncomeSourceSchema.safeParse({
      name: "Salary",
      amount: -1,
      frequency: "monthly",
      dueDate: "2026-04-15",
    });
    expect(result.success).toBe(false);
  });
  it("rejects unknown frequency", () => {
    const result = createIncomeSourceSchema.safeParse({
      name: "Salary",
      amount: 5000,
      frequency: "fortnightly",
      dueDate: "2026-04-15",
    });
    expect(result.success).toBe(false);
  });
});
```

---

## Layer C — Backend Service Tests

**When:** Testing business logic in a service file. Uses mocked Prisma — no real database.

**Files:** `apps/backend/src/services/*.test.ts` (beside the service)

**Snippet:**

```typescript
import { describe, it, expect, mock, beforeEach } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";

// Mock must be declared before importing the module under test
mock.module("../config/database.js", () => ({ prisma: prismaMock }));

const { waterfallService } = await import("./waterfall.service.js");

beforeEach(() => {
  resetPrismaMocks();
  // listIncome also reads amount periods; default to none
  prismaMock.itemAmountPeriod.findMany.mockResolvedValue([]);
});

describe("waterfallService.listIncome", () => {
  it("returns income sources for the household", async () => {
    prismaMock.incomeSource.findMany.mockResolvedValue([
      {
        id: "inc-1",
        householdId: "hh-1",
        name: "Salary",
        frequency: "monthly",
        dueDate: new Date("2026-04-25"),
        sortOrder: 0,
        subcategoryId: "sub-1",
        lastReviewedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    const result = await waterfallService.listIncome("hh-1");
    expect(result).toHaveLength(1);
    expect(result[0]!.name).toBe("Salary");
  });

  it("propagates database errors", async () => {
    prismaMock.incomeSource.findMany.mockRejectedValue(new Error("db down"));
    await expect(waterfallService.listIncome("hh-1")).rejects.toThrow();
  });
});
```

**The mock is typed.** `prismaMock` is derived from the generated Prisma client
(`Prisma.TypeMap`), so a model or method that does not exist fails type-check,
each method's arguments are the real Prisma args, and a resolved value must use
the model's real field names and types. Resolved values are deep-partial: a
fixture spells out only the fields the code under test reads, but every field it
spells out is checked, and loaded relations (`include`) and `_count` are allowed.
`ModelFixture<"User">` names that type; `FullModelFixture<"User">` is a complete
row. Avoid `as any` on fixtures: it switches that check off.

**Transaction pattern:**

```typescript
// $transaction calls the callback with prismaMock by default, and resetPrismaMocks()
// restores that default. Override it only to simulate a failing transaction.
prismaMock.$transaction.mockImplementation(async (fn) => fn(prismaMock));
```

---

## Layer D — Backend Route Tests

**When:** Testing HTTP routes — auth enforcement, request validation, response shape. Mocks the service layer.

**Files:** `apps/backend/src/routes/*.test.ts` (beside the route)

**Snippet:**

```typescript
import { describe, it, expect, mock, beforeAll, beforeEach, afterAll } from "bun:test";
import type { FastifyInstance } from "fastify";
import { buildTestApp } from "../test/helpers/fastify";
import { errorHandler } from "../middleware/errorHandler";
import { AuthenticationError } from "../utils/errors";

// Mock the service layer — don't test business logic here.
// The real test mocks every method the route file uses.
const waterfallServiceMock = {
  getWaterfallSummary: mock(() =>
    Promise.resolve({ income: {}, committed: {}, discretionary: {}, surplus: {} })
  ),
};
mock.module("../services/waterfall.service", () => ({ waterfallService: waterfallServiceMock }));

// Mock auth so tests control who the caller is
mock.module("../middleware/auth.middleware", () => ({ authMiddleware: mock(() => {}) }));

import { authMiddleware } from "../middleware/auth.middleware";
import { waterfallRoutes } from "./waterfall.routes";

let app: FastifyInstance;
beforeAll(async () => {
  app = await buildTestApp();
  app.setErrorHandler(errorHandler);
  await app.register(waterfallRoutes, { prefix: "/api/waterfall" });
  await app.ready();
});
afterAll(async () => app.close());

beforeEach(() => {
  (authMiddleware as any).mockImplementation(async (request: any) => {
    if (!request.headers.authorization?.startsWith("Bearer ")) {
      throw new AuthenticationError("No authorization token provided");
    }
    request.user = { userId: "user-1", email: "test@test.com" };
    request.householdId = "hh-1";
  });
});

describe("GET /api/waterfall", () => {
  it("returns 401 without auth token", async () => {
    const res = await app.inject({ method: "GET", url: "/api/waterfall" });
    expect(res.statusCode).toBe(401);
  });

  it("returns waterfall summary when authenticated", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/waterfall",
      headers: { authorization: "Bearer valid-token" },
    });
    expect(res.statusCode).toBe(200);
  });
});
```

---

## DI Clock Pattern

**When:** A function depends on the current date/time (`new Date()`), making its tests non-deterministic.

**Convention:** Add an optional `now` parameter with `new Date()` as the default. Call sites that don't pass `now` behave identically to before. Tests pass a synthetic date to exercise boundary conditions.

```typescript
// Service function — accepts optional `today`
async getIsaAllowanceSummary(householdId: string, today: Date = new Date()) {
  // Use `today` instead of `new Date()` throughout
}

// Test — injects synthetic date
it("computes correct tax year boundary", async () => {
  const today = new Date("2026-03-15");
  const result = await assetsService.getIsaAllowanceSummary("hh-1", today);
  expect(result.taxYearStart).toContain("2025"); // Before April 6
});
```

**Functions using this pattern:**

| Function                                                                          | File                          | Boundary tested                |
| --------------------------------------------------------------------------------- | ----------------------------- | ------------------------------ |
| `ensureJan1Snapshot`, `getFinancialSummary`                                       | `snapshot.service.ts`         | Auto-snapshot creation         |
| `getIsaAllowanceSummary`                                                          | `assets.service.ts`           | ISA tax year start/end         |
| `setCurrentAmount`, `syncCurrentDueDate`, `getCurrentAmount`, `getLifecycleState` | `period.service.ts`           | Which amount period is current |
| `buildEvents`                                                                     | `cashflow.service.ts`         | Projected disposal proceeds    |
| `monthsElapsed`                                                                   | `frontend/utils/staleness.ts` | Staleness month calculation    |
| `isStale`                                                                         | `frontend/utils/staleness.ts` | Staleness threshold comparison |
| `stalenessLabel`                                                                  | `frontend/utils/staleness.ts` | Human-readable staleness text  |

---

## Infrastructure Reference

| File                                               | Purpose                                                                                                                                                                                                                   |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/backend/src/test/setup.ts`                   | Sets env vars before test imports: `DATABASE_URL` (from `TEST_DATABASE_URL` if set, else the local test DB), JWT and cookie secrets, `NODE_ENV=test`                                                                      |
| `apps/backend/src/test/fixtures/index.ts`          | Builders typed against the schema: `buildUser()`, `buildHousehold()`, `buildMember()`, `buildHouseholdInvite()`                                                                                                           |
| `apps/backend/src/test/mocks/prisma.ts`            | `prismaMock` (every model, typed from the Prisma client), `resetPrismaMocks()` (call in `beforeEach`), `ModelFixture` / `FullModelFixture` types                                                                          |
| `apps/backend/src/test/route-auth.test.ts`         | Walks the registered route table: every route except the public allowlist must run `authMiddleware` or `userOnlyAuth` first                                                                                               |
| `apps/backend/src/test/helpers/fastify.ts`         | `buildTestApp()` — minimal Fastify instance for route tests (cookie and CSRF plugins only)                                                                                                                                |
| `apps/backend/src/test/helpers/test-db.ts`         | Real-database helpers for journey tests (for example `truncateAllTables()`); guarded to `NODE_ENV=test`                                                                                                                   |
| `apps/backend/src/test/journeys/*.journey.test.ts` | Journey tests — build the real app and run against the real test database; each calls `enforceContract(app)` so every response is checked against the API contract ([api-contract.md](api-contract.md))                   |
| `apps/backend/src/test/helpers/contract.ts`        | `enforceContract(app)`, `matchRoute()` and `buildAppWithRouteList()` for the API contract checks                                                                                                                          |
| `apps/backend/src/test/helpers/api-client.ts`      | `ApiTestClient` — calls a route by its contract key, with cookies, CSRF and bearer token handled                                                                                                                          |
| `apps/backend/scripts/run-tests.ts`                | Runs each `.test.ts` under `src/` (journeys included) in its own subprocess to prevent mock leakage, one at a time (the database tests share one database). A thin call into the shared `scripts/isolated-test-runner.ts` |

**Fixture builders** — all accept an optional overrides object:

```typescript
import { buildUser, buildHousehold, buildMember } from "../test/fixtures";

// IDs come from a module-level counter: 00000000-0000-0000-0000-000000000001, ...000002, etc.
const user = buildUser({ email: "custom@test.com" });
const household = buildHousehold({ name: "My Household" });
const member = buildMember({ role: "owner", userId: user.id, householdId: household.id });
```

---

## Conventions for Adding New Tests

### Service test

1. Create `<name>.service.test.ts` beside the service
2. `mock.module("../config/database", ...)` before importing the service
3. `resetPrismaMocks()` in `beforeEach`
4. Cover: success path, validation failure, not-found / ownership error, edge cases
5. Assert `$transaction` behavior for multi-step writes

### Route test

1. Create `<name>.routes.test.ts` beside the route
2. Mock the service module(s) and `../middleware/auth.middleware` (and `../config/database` if the route touches Prisma directly)
3. Use `buildTestApp()`, set `errorHandler`, register the route plugin, then call `app.inject()`
4. Assert: 401 without auth, 400 for bad input, correct status code + response body for happy path

### Schema test

1. Create `<name>.schemas.test.ts` beside the schema in `packages/shared`
2. Use `safeParse` for all assertions
3. Cover: valid input, invalid/missing required fields, enum bounds, optional fields, transforms

### Data migration test

A migration that changes existing data gets a database test that runs it on rows in the old shape (example: `src/db/backend-performance.migration.db.test.ts`):

1. With a `pg` client, create a scratch Postgres schema and `SET search_path` to it, so the shared test database's own tables are untouched
2. Apply every earlier migration file, insert old-shape rows, then apply the new migration
3. Assert the converted values, then apply the migration again and assert nothing changed (it must be safe to re-run)
4. Drop the scratch schema in `afterAll`

---

## Current Gaps

- Expand service coverage — not all services have tests yet
