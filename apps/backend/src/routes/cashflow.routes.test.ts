import { describe, it, expect, mock, beforeEach } from "bun:test";
import { prismaMock, resetPrismaMocks } from "../test/mocks/prisma";
import { itRejects, mockAuthModule, useRouteApp } from "../test/helpers/route-kit";

mock.module("../config/database", () => ({ prisma: prismaMock }));
// Audit service is called from cashflowService.updateAccountCashflowLink when ctx provided.
mock.module("../services/audit.service", () => ({
  audited: async ({ mutation }: any) => mutation(prismaMock),
  auditEventTx: async (tx: any, entry: any) => tx.auditLog.create({ data: entry }),
  auditEventsTx: async (tx: any, entries: any[]) => tx.auditLog.createMany({ data: entries }),
  computeDiff: () => [],
  actorFields: (ctx: object) => ctx,
}));
mockAuthModule();

const { cashflowRoutes } = await import("./cashflow.routes.js");

const api = useRouteApp(cashflowRoutes, "/api/cashflow");

beforeEach(() => resetPrismaMocks());

/** A household with nothing in it: every projection input is empty. */
function emptyHousehold() {
  for (const model of [
    "account",
    "incomeSource",
    "committedItem",
    "discretionaryItem",
    "itemAmountPeriod",
    "asset",
  ] as const) {
    prismaMock[model].findMany.mockResolvedValue([] as any);
  }
  prismaMock.householdSettings.findUnique.mockResolvedValue(null);
}

itRejects(api, 400, [
  { method: "GET", url: "/api/cashflow/projection?monthCount=99", name: "monthCount bounds" },
  { method: "GET", url: "/api/cashflow/shortfall?windowDays=120", name: "windowDays > 90" },
]);

describe("GET /api/cashflow/projection", () => {
  it("returns projection for default 12 months", async () => {
    emptyHousehold();
    const res = await api.get("/api/cashflow/projection");
    expect(res.statusCode).toBe(200);
    expect(res.json().months).toHaveLength(12);
  });
});

describe("GET /api/cashflow/month", () => {
  it("returns month detail for valid year/month", async () => {
    emptyHousehold();
    const now = new Date();
    const res = await api.get(
      `/api/cashflow/month?year=${now.getFullYear()}&month=${now.getMonth() + 1}`
    );
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveProperty("dailyTrace");
  });
});

describe("GET /api/cashflow/linkable-accounts", () => {
  it("returns array of linkable accounts", async () => {
    prismaMock.account.findMany.mockResolvedValue([] as any);
    const res = await api.get("/api/cashflow/linkable-accounts");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
  });
});

describe("PATCH /api/cashflow/linkable-accounts/:id", () => {
  it("updates a single account's isCashflowLinked", async () => {
    prismaMock.account.findUnique.mockResolvedValue({
      id: "a1",
      householdId: "hh-1",
      type: "Current",
      isCashflowLinked: false,
    } as any);
    prismaMock.account.update.mockResolvedValue({ id: "a1", isCashflowLinked: true } as any);

    const res = await api.patch("/api/cashflow/linkable-accounts/a1", { isCashflowLinked: true });
    expect(res.statusCode).toBe(200);
  });
});

describe("POST /api/cashflow/linkable-accounts/bulk", () => {
  it("updates multiple accounts in one request", async () => {
    prismaMock.account.findMany.mockResolvedValue([
      { id: "a1", householdId: "hh-1", type: "Current", name: "Main" },
      { id: "a2", householdId: "hh-1", type: "Savings", name: "Saver" },
    ] as any);
    prismaMock.$transaction.mockImplementation(async (fn: any) => fn(prismaMock));
    prismaMock.account.update.mockResolvedValue({} as any);
    prismaMock.auditLog.create.mockResolvedValue({} as any);

    const res = await api.post("/api/cashflow/linkable-accounts/bulk", {
      updates: [
        { accountId: "a1", isCashflowLinked: true },
        { accountId: "a2", isCashflowLinked: false },
      ],
    });
    expect(res.statusCode).toBe(200);
  });
});

describe("GET /api/cashflow/shortfall", () => {
  it("returns shortfall payload for authenticated user", async () => {
    emptyHousehold();
    const res = await api.get("/api/cashflow/shortfall?windowDays=30");
    expect(res.statusCode).toBe(200);
    const body = res.json();
    for (const key of ["items", "balanceToday", "lowest", "linkedAccountCount"]) {
      expect(body).toHaveProperty(key);
    }
    expect(Array.isArray(body.items)).toBe(true);
  });
});
