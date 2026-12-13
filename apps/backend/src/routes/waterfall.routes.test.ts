import { describe, it, expect, mock } from "bun:test";
import { ConflictError } from "../utils/errors";
import {
  OVERSIZED_ID,
  itGatesRoles,
  itRejects,
  itRequiresAuth,
  mockAuthModule,
  serviceMock,
  useRouteApp,
} from "../test/helpers/route-kit";

const now = new Date().toISOString();
const mockIncomeSource = {
  id: "inc-1",
  householdId: "hh-1",
  name: "Salary",
  frequency: "monthly",
  incomeType: "salary",
  dueDate: new Date("2026-01-01"),
  memberId: null,
  sortOrder: 0,
  lastReviewedAt: now,
  createdAt: now,
  updatedAt: now,
};
const mockCommittedBill = {
  id: "bill-1",
  householdId: "hh-1",
  name: "Rent",
  memberId: null,
  sortOrder: 0,
  lastReviewedAt: now,
  createdAt: now,
  updatedAt: now,
};
const mockDiscretionaryCategory = {
  id: "disc-1",
  householdId: "hh-1",
  name: "Groceries",
  subcategoryId: "sub-food",
  sortOrder: 0,
  lastReviewedAt: now,
  createdAt: now,
  updatedAt: now,
};
const mockSubcategory = {
  id: "sub-new",
  householdId: "hh-1",
  tier: "committed",
  name: "Subscriptions",
  sortOrder: 7,
  isLocked: false,
  isDefault: false,
  lockedByPlanner: false,
  createdAt: new Date(),
  updatedAt: new Date(),
};

// Create, update and confirm answer with the item read back by id.
const byId = (item: { id: string }) => () => Promise.resolve(item);

const waterfallService = serviceMock({
  getWaterfallSummary: {
    income: { total: 5000, byType: [], monthly: [], nonMonthly: [], oneOff: [] },
    committed: { monthlyTotal: 1000, monthlyAvg12: 100, bills: [], nonMonthlyBills: [] },
    discretionary: { total: 500, categories: [], savings: { total: 0, allocations: [] } },
    surplus: { amount: 3400, percentOfIncome: 68 },
  },
  listIncome: [mockIncomeSource],
  getIncome: byId(mockIncomeSource),
  getCommitted: byId(mockCommittedBill),
  getDiscretionary: byId(mockDiscretionaryCategory),
  createIncome: mockIncomeSource,
  updateIncome: mockIncomeSource,
  createCommitted: mockCommittedBill,
  updateCommitted: mockCommittedBill,
  createDiscretionary: mockDiscretionaryCategory,
  updateDiscretionary: mockDiscretionaryCategory,
  deleteAll: undefined,
  listItemPeriods: [],
  deleteItemPeriod: undefined,
});
const snapshotService = serviceMock({
  ensureJan1Snapshot: undefined,
  ensureBaselineSnapshot: undefined,
  getFinancialSummary: {
    current: { netWorth: null, income: 5000, committed: 1300, discretionary: 800, surplus: 2900 },
    sparklines: { netWorth: [], income: [], committed: [], discretionary: [], surplus: [] },
  },
});
const subcategoryService = serviceMock({
  listForTier: [],
  batchSave: undefined,
  getItemCounts: {},
  resetToDefaults: undefined,
  create: mockSubcategory,
});

mock.module("../services/waterfall.service", () => ({ waterfallService }));
mock.module("../services/snapshot.service", () => ({ snapshotService }));
mock.module("../services/subcategory.service", () => ({ subcategoryService }));
mock.module("../config/database.js", () => ({
  prisma: {
    incomeSource: { findUnique: mock(() => Promise.resolve(null)) },
    committedItem: { findUnique: mock(() => Promise.resolve(null)) },
    discretionaryItem: { findUnique: mock(() => Promise.resolve(null)) },
  },
}));
mockAuthModule();

import { waterfallRoutes } from "./waterfall.routes";

const api = useRouteApp(waterfallRoutes, "/api/waterfall", {
  mocks: [waterfallService, snapshotService, subcategoryService],
});
const actor = expect.objectContaining({ actorId: "user-1", householdId: "hh-1" });

const incomeBody = { name: "Salary", amount: 5000, frequency: "monthly", dueDate: "2026-01-01" };
const committedBody = { name: "Rent", amount: 1000, subcategoryId: "sub-1", dueDate: "2026-01-01" };
const discretionaryBody = { name: "Groceries", amount: 400, subcategoryId: "sub-food" };

itRequiresAuth(api, [
  { method: "GET", url: "/api/waterfall" },
  { method: "GET", url: "/api/waterfall/income" },
  { method: "POST", url: "/api/waterfall/income", payload: incomeBody },
  { method: "POST", url: "/api/waterfall/committed", payload: committedBody },
  { method: "POST", url: "/api/waterfall/discretionary", payload: discretionaryBody },
  { method: "GET", url: "/api/waterfall/financial-summary" },
  { method: "POST", url: "/api/waterfall/subcategories/income", payload: { name: "Foo" } },
  {
    method: "DELETE",
    url: "/api/waterfall/all",
    payload: {},
    notCalled: [waterfallService.deleteAll],
  },
]);

itRejects(api, 400, [
  {
    method: "POST",
    url: "/api/waterfall/income",
    payload: { name: "Salary", amount: 5000, frequency: "weekly" },
    name: "missing dueDate",
  },
  {
    method: "POST",
    url: "/api/waterfall/income",
    payload: { amount: 5000, frequency: "monthly" },
    name: "missing name",
  },
  {
    method: "PATCH",
    url: "/api/waterfall/income/inc-1",
    payload: { amount: -5 },
    name: "non-positive amount",
  },
  {
    method: "POST",
    url: "/api/waterfall/committed",
    payload: { name: "Rent" },
    name: "missing amount",
  },
  {
    method: "POST",
    url: "/api/waterfall/discretionary",
    payload: { name: "Groceries" },
    name: "missing amount",
  },
  { method: "GET", url: "/api/waterfall/subcategories/surplus", name: "invalid tier" },
  {
    method: "PUT",
    url: "/api/waterfall/subcategories/surplus",
    payload: { subcategories: [], reassignments: [] },
    name: "invalid tier",
  },
  {
    method: "PUT",
    url: "/api/waterfall/subcategories/income",
    payload: { subcategories: "not-an-array" },
    name: "invalid payload",
  },
  { method: "GET", url: "/api/waterfall/subcategories/surplus/counts", name: "invalid tier" },
  {
    method: "POST",
    url: "/api/waterfall/subcategories/surplus",
    payload: { name: "Foo" },
    name: "invalid tier",
  },
  {
    method: "POST",
    url: "/api/waterfall/subcategories/income",
    payload: { name: "  " },
    name: "blank name",
  },
  {
    method: "POST",
    url: "/api/waterfall/subcategories/reset",
    payload: { reassignments: "not-an-array" },
    name: "invalid payload",
  },
  {
    method: "GET",
    url: `/api/waterfall/periods/income_source/${OVERSIZED_ID}`,
    name: "malformed itemId (#SEC-6)",
    notCalled: [waterfallService.listItemPeriods],
  },
]);

describe("summary and lists", () => {
  it("GET /api/waterfall returns 200 with waterfall summary", async () => {
    const res = await api.get("/api/waterfall");
    expect(res.statusCode).toBe(200);
    expect(res.json().surplus).toBeDefined();
    expect(res.json().income).toBeDefined();
  });

  it("GET /api/waterfall/income returns 200 with income list", async () => {
    const res = await api.get("/api/waterfall/income");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveLength(1);
  });

  it("GET /api/waterfall/financial-summary returns 200 with financial summary shape", async () => {
    const res = await api.get("/api/waterfall/financial-summary");
    expect(res.statusCode).toBe(200);
    expect(res.json().current).toBeDefined();
    expect(res.json().sparklines).toBeDefined();
    expect(snapshotService.getFinancialSummary).toHaveBeenCalled();
  });
});

describe("create", () => {
  it.each([
    ["income", incomeBody, "Salary"],
    ["committed", committedBody, "Rent"],
    ["discretionary", discretionaryBody, "Groceries"],
  ] as const)(
    "POST /api/waterfall/%s returns 201 with the created item",
    async (tier, body, name) => {
      const res = await api.post(`/api/waterfall/${tier}`, body);
      expect(res.statusCode).toBe(201);
      expect(res.json().name).toBe(name);
    }
  );

  it("POST /api/waterfall/discretionary sends amount (not monthlyBudget)", async () => {
    waterfallService.createDiscretionary.mockResolvedValue({ id: "di-1" });
    const res = await api.post("/api/waterfall/discretionary", discretionaryBody);
    expect(res.statusCode).toBe(201);
  });

  it("POST /api/waterfall/committed sends valid payload with subcategoryId", async () => {
    waterfallService.createCommitted.mockResolvedValue({ id: "ci-1" });
    const res = await api.post("/api/waterfall/committed", { ...committedBody, amount: 1200 });
    expect(res.statusCode).toBe(201);
  });
});

// ─── PATCH: amount / frequency / dueDate survive schema parsing (bug #108) ──────

describe("PATCH update schemas accept amount and forward it to the service", () => {
  it.each([
    ["income/inc-1", "updateIncome", { amount: 1500, frequency: "yearly" }],
    ["committed/ci-1", "updateCommitted", { amount: 350 }],
    ["discretionary/di-1", "updateDiscretionary", { amount: 75 }],
  ] as const)("PATCH /api/waterfall/%s forwards the amount in data", async (path, method, body) => {
    const res = await api.patch(`/api/waterfall/${path}`, {
      ...body,
      ...(method === "updateDiscretionary" ? { dueDate: "2026-09-01" } : {}),
    });
    expect(res.statusCode).toBe(200);
    const data = waterfallService[method].mock.calls.at(-1)![2] as Record<string, unknown>;
    expect(data).toMatchObject(body);
    if (method === "updateDiscretionary") expect(data.dueDate).toBeInstanceOf(Date);
  });
});

// ─── Delete all (SEC-1: owner/admin only + audited) ─────────────────────────────

describe("DELETE /api/waterfall/all", () => {
  const deleteAll = {
    method: "DELETE" as const,
    url: "/api/waterfall/all",
    payload: { confirm: true },
    notCalled: [waterfallService.deleteAll],
  };

  itGatesRoles(api, deleteAll, { owner: 204, admin: 204, member: 403 }, (res) => {
    if (res.statusCode !== 204) return;
    expect(waterfallService.deleteAll).toHaveBeenCalledTimes(1);
    // deleteAll(householdId, actorCtx)
    expect(waterfallService.deleteAll).toHaveBeenCalledWith("hh-1", actor);
  });
});

// ─── Snapshots ────────────────────────────────────────────────────────────────

describe("snapshot pre-handlers", () => {
  it("triggers ensureBaselineSnapshot before the mutation handler", async () => {
    await api.post("/api/waterfall/income", incomeBody);
    expect(snapshotService.ensureBaselineSnapshot).toHaveBeenCalled();
  });

  it("fails a mutation with 500 when the baseline snapshot cannot be written", async () => {
    snapshotService.ensureBaselineSnapshot.mockRejectedValueOnce(new Error("db down"));
    const res = await api.post("/api/waterfall/income", incomeBody);
    expect(res.statusCode).toBe(500);
    expect(waterfallService.createIncome).not.toHaveBeenCalled();
  });

  it("fails the summary load with 500 when the 1 January snapshot cannot be written", async () => {
    snapshotService.ensureJan1Snapshot.mockRejectedValueOnce(new Error("db down"));
    const res = await api.get("/api/waterfall");
    expect(res.statusCode).toBe(500);
  });
});

// ─── Subcategories ────────────────────────────────────────────────────────────

describe("subcategories", () => {
  it("GET /subcategories/:tier returns subcategories for a valid tier", async () => {
    const subs = [{ id: "sub-1", name: "Salary", tier: "income" }];
    subcategoryService.listForTier.mockResolvedValue(subs);
    const res = await api.get("/api/waterfall/subcategories/income");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(subs);
    expect(subcategoryService.listForTier).toHaveBeenCalledWith("hh-1", "income");
  });

  it("PUT /subcategories/:tier saves subcategories for a valid tier", async () => {
    const body = {
      subcategories: [
        { id: "sub-1", name: "Employment", sortOrder: 0 },
        { id: "sub-2", name: "Other", sortOrder: 1 },
      ],
      reassignments: [],
    };
    subcategoryService.batchSave.mockResolvedValue(body.subcategories);
    const res = await api.put("/api/waterfall/subcategories/income", body);
    expect(res.statusCode).toBe(200);
    expect(subcategoryService.batchSave).toHaveBeenCalledWith("hh-1", "income", body, actor);
  });

  it("GET /subcategories/:tier/counts returns item counts for a tier", async () => {
    subcategoryService.getItemCounts.mockResolvedValue({ "sub-1": 3, "sub-2": 1 });
    const res = await api.get("/api/waterfall/subcategories/income/counts");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ "sub-1": 3, "sub-2": 1 });
  });

  it("POST /subcategories/:tier creates a new subcategory with unlocked/non-default flags", async () => {
    const res = await api.post("/api/waterfall/subcategories/committed", {
      name: "Subscriptions",
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      name: "Subscriptions",
      tier: "committed",
      isLocked: false,
      isDefault: false,
      householdId: "hh-1",
    });
  });

  it("POST /subcategories/:tier rejects duplicate names in same tier with 409", async () => {
    subcategoryService.create.mockRejectedValue(
      new ConflictError("A subcategory with that name already exists")
    );
    const res = await api.post("/api/waterfall/subcategories/committed", {
      name: "Subscriptions",
    });
    expect(res.statusCode).toBe(409);
  });

  it("POST /subcategories/reset resets subcategories to defaults", async () => {
    const body = {
      reassignments: [{ fromSubcategoryId: "sub-custom", toSubcategoryId: "sub-other" }],
    };
    const res = await api.post("/api/waterfall/subcategories/reset", body);
    expect(res.statusCode).toBe(204);
    expect(subcategoryService.resetToDefaults).toHaveBeenCalledWith("hh-1", body, actor);
  });
});

describe("periods", () => {
  it("GET /periods/:itemType/:itemId passes the ids to the ownership-checked service", async () => {
    const res = await api.get("/api/waterfall/periods/income_source/inc-1");
    expect(res.statusCode).toBe(200);
    expect(waterfallService.listItemPeriods).toHaveBeenCalledWith("hh-1", "income_source", "inc-1");
  });

  it("DELETE /periods/:id returns 204 with no body", async () => {
    const res = await api.delete("/api/waterfall/periods/p-1");
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe("");
    expect(waterfallService.deleteItemPeriod).toHaveBeenCalledWith("hh-1", "p-1", actor);
  });
});
