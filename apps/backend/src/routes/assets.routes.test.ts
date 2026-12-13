import { describe, it, expect, mock } from "bun:test";
import { ValidationError } from "../utils/errors.js";
import {
  itRejects,
  itRequiresAuth,
  mockAuthModule,
  serviceMock,
  useRouteApp,
} from "../test/helpers/route-kit";

const assetsService = serviceMock({
  getSummary: { assetTotals: {}, accountTotals: {}, grandTotal: 0 },
  listAssetsByType: [],
  createAsset: { id: "a-1", name: "Test", type: "Property" },
  deleteAsset: { id: "a-1" },
  recordAssetBalance: { id: "b-1", value: 100 },
  listAssetBalances: [{ id: "b-1", value: 100 }],
  updateAssetBalance: { id: "b-1", value: 200 },
  deleteAssetBalance: { id: "b-1" },
  listAccountsByType: [],
  createAccount: { id: "ac-1", name: "SIPP", type: "Pension" },
  updateAccount: { id: "ac-1", name: "Updated" },
  listAccountBalances: [{ id: "b-1", value: 500 }],
  updateAccountBalance: { id: "b-1", value: 600 },
  deleteAccountBalance: { id: "b-1" },
  getIsaAllowanceSummary: { annualLimit: 20000, byMember: [] },
});
mock.module("../services/assets.service.js", () => ({ assetsService }));
mockAuthModule();

const { assetsRoutes } = await import("./assets.routes.js");

const api = useRouteApp(assetsRoutes, "/api/assets", { mocks: [assetsService] });
const actor = expect.any(Object);

describe("GET /api/assets/summary", () => {
  it("returns 200 with summary", async () => {
    const res = await api.get("/api/assets/summary");
    expect(res.statusCode).toBe(200);
    expect(assetsService.getSummary).toHaveBeenCalledWith("hh-1");
  });
});

describe("GET /api/assets/{assets,accounts}/:type", () => {
  it.each([
    ["assets", "Property", "listAssetsByType", ""],
    ["assets", "Property", "listAssetsByType", "?disposed=true"],
    ["accounts", "Pension", "listAccountsByType", ""],
    ["accounts", "Pension", "listAccountsByType", "?disposed=true"],
  ] as const)("GET /%s/%s%s lists items of the type", async (kind, type, method, query) => {
    const res = await api.get(`/api/assets/${kind}/${type}${query}`);
    expect(res.statusCode).toBe(200);
    expect(assetsService[method]).toHaveBeenCalledWith("hh-1", type, {
      includeDisposed: query !== "",
    });
  });

  itRejects(api, 400, [
    { method: "GET", url: "/api/assets/assets/Property?disposed=yes", name: "non-boolean" },
    { method: "GET", url: "/api/assets/accounts/Pension?disposed=yes", name: "non-boolean" },
  ]);
});

describe("POST /api/assets/assets", () => {
  it("creates asset and returns 201", async () => {
    const res = await api.post("/api/assets/assets", { name: "Test", type: "Property" });
    expect(res.statusCode).toBe(201);
    expect(assetsService.createAsset).toHaveBeenCalled();
  });
});

describe("POST /api/assets/assets/:assetId/balance", () => {
  it("records balance and returns 201", async () => {
    const res = await api.post("/api/assets/assets/a-1/balance", {
      value: 190000,
      date: "2026-03-30",
    });
    expect(res.statusCode).toBe(201);
    expect(assetsService.recordAssetBalance).toHaveBeenCalledWith(
      "hh-1",
      "a-1",
      expect.objectContaining({ value: 190000 }),
      actor
    );
  });
});

describe("POST /api/assets/accounts", () => {
  it("creates account with initialValue and forwards to service", async () => {
    const res = await api.post("/api/assets/accounts", {
      name: "HSBC Current",
      type: "Current",
      initialValue: 1500,
    });
    expect(res.statusCode).toBe(201);
    expect(assetsService.createAccount).toHaveBeenCalledWith(
      "hh-1",
      expect.objectContaining({ name: "HSBC Current", type: "Current", initialValue: 1500 }),
      actor
    );
  });
});

describe("DELETE /api/assets/assets/:assetId", () => {
  it("deletes asset and returns 204 with no body", async () => {
    const res = await api.delete("/api/assets/assets/a-1");
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe("");
    expect(assetsService.deleteAsset).toHaveBeenCalledWith("hh-1", "a-1", actor);
  });
});

describe("PATCH /api/assets/accounts/:id — monthlyContributionLimit guard", () => {
  it("returns 400 when service rejects a non-null limit on a non-Savings account", async () => {
    assetsService.updateAccount.mockImplementationOnce(() => {
      throw new ValidationError("monthlyContributionLimit is only valid on Savings accounts");
    });
    const res = await api.patch("/api/assets/accounts/ac-1", { monthlyContributionLimit: 200 });
    expect(res.statusCode).toBe(400);
  });

  it("returns 200 when setting a limit on a Savings account", async () => {
    assetsService.updateAccount.mockResolvedValueOnce({
      id: "ac-1",
      type: "Savings",
      monthlyContributionLimit: 200,
    });
    const res = await api.patch("/api/assets/accounts/ac-1", { monthlyContributionLimit: 200 });
    expect(res.statusCode).toBe(200);
    expect(res.json().monthlyContributionLimit).toBe(200);
  });
});

describe("GET /api/assets/accounts/isa-allowance", () => {
  itRequiresAuth(api, [{ method: "GET", url: "/api/assets/accounts/isa-allowance" }]);

  it("returns the household's ISA allowance summary, scoped by the middleware", async () => {
    assetsService.getIsaAllowanceSummary.mockResolvedValueOnce({
      annualLimit: 20000,
      byMember: [{ memberId: "m-1", memberName: "Alice", contributed: 5000, remaining: 15000 }],
    });
    const res = await api.get("/api/assets/accounts/isa-allowance");
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toHaveProperty("annualLimit", 20000);
    expect(Array.isArray(body.byMember)).toBe(true);
    expect(assetsService.getIsaAllowanceSummary).toHaveBeenCalledWith("hh-1");
  });
});

describe.each([
  ["assets", "Asset"],
  ["accounts", "Account"],
] as const)("balance entry routes (%s)", (kind, Noun) => {
  const base = `/api/assets/${kind}/x-1/balances`;

  it("GET lists the full balance history", async () => {
    const res = await api.get(base);
    expect(res.statusCode).toBe(200);
    expect(assetsService[`list${Noun}Balances`]).toHaveBeenCalledWith("hh-1", "x-1");
  });

  it("PATCH updates a single entry", async () => {
    const res = await api.patch(`${base}/b-1`, { value: 200, date: "2026-02-01" });
    expect(res.statusCode).toBe(200);
    expect(assetsService[`update${Noun}Balance`]).toHaveBeenCalledWith(
      "hh-1",
      "x-1",
      "b-1",
      { value: 200, date: "2026-02-01" },
      actor
    );
  });

  itRejects(api, 400, [
    {
      method: "PATCH",
      url: `${base}/b-1`,
      payload: {},
      name: "empty body",
      notCalled: [assetsService[`update${Noun}Balance`]],
    },
    { method: "PATCH", url: `${base}/b-1`, payload: { value: -5 }, name: "negative value" },
  ]);

  it("DELETE removes a single entry", async () => {
    const res = await api.delete(`${base}/b-1`);
    expect(res.statusCode).toBe(204);
    expect(assetsService[`delete${Noun}Balance`]).toHaveBeenCalledWith("hh-1", "x-1", "b-1", actor);
  });
});
