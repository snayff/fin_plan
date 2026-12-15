import { describe, it, expect, mock } from "bun:test";
import {
  itRequiresAuth,
  mockAuthModule,
  serviceMock,
  useRouteApp,
} from "../test/helpers/route-kit";

const mockExportEnvelope = {
  schemaVersion: 1,
  exportedAt: "2026-01-01T00:00:00.000Z",
  household: { name: "Test Household" },
  settings: {},
  members: [],
  subcategories: [],
  incomeSources: [],
  committedItems: [],
  discretionaryItems: [],
  itemAmountPeriods: [],
  assets: [],
  accounts: [],
  plannerYearBudgets: [],
  giftPersons: [],
};

const exportService = serviceMock({ exportHousehold: mockExportEnvelope });
const importService = serviceMock({
  importHousehold: { success: true, householdId: "household-new-1" },
  validateImportData: () => ({ valid: true }),
});
mock.module("../services/export.service", () => ({ exportService }));
mock.module("../services/import.service", () => ({ importService }));
mockAuthModule();

import { exportImportRoutes } from "./export-import.routes";

const api = useRouteApp(exportImportRoutes, "/api", { mocks: [exportService, importService] });

itRequiresAuth(api, [
  { method: "GET", url: "/api/households/export" },
  { method: "POST", url: "/api/households/import?mode=create_new", payload: {} },
  { method: "POST", url: "/api/households/validate-import", payload: {} },
]);

describe("GET /api/households/export", () => {
  it("returns 200 with the export envelope for an owner", async () => {
    const res = await api.get("/api/households/export");

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.schemaVersion).toBe(1);
    expect(body.household.name).toBe("Test Household");
    expect(exportService.exportHousehold).toHaveBeenCalledWith(
      "hh-1",
      "user-1",
      expect.any(Object)
    );
  });
});

describe("POST /api/households/import", () => {
  it("returns 200 with success + householdId for create_new mode", async () => {
    const res = await api.post("/api/households/import?mode=create_new", {
      schemaVersion: 1,
      household: { name: "Imported" },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.householdId).toBe("household-new-1");
    expect(importService.importHousehold).toHaveBeenCalledWith(
      "hh-1",
      "user-1",
      expect.objectContaining({ schemaVersion: 1 }),
      "create_new",
      expect.any(Object)
    );
  });

  it("returns 200 for overwrite mode", async () => {
    const res = await api.post("/api/households/import?mode=overwrite", {
      schemaVersion: 1,
      household: { name: "Imported" },
    });

    expect(res.statusCode).toBe(200);
    expect(importService.importHousehold).toHaveBeenCalledWith(
      "hh-1",
      "user-1",
      expect.anything(),
      "overwrite",
      expect.any(Object)
    );
  });
});

describe("POST /api/households/validate-import", () => {
  it("returns { valid: true } for a valid body", async () => {
    const res = await api.post("/api/households/validate-import", {
      schemaVersion: 1,
      household: { name: "x" },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ valid: true });
    expect(importService.validateImportData).toHaveBeenCalled();
  });

  it("returns { valid: false, errors: [...] } for an invalid body", async () => {
    importService.validateImportData.mockReturnValue({
      valid: false,
      errors: ["household: Required"],
    });

    const res = await api.post("/api/households/validate-import", { bogus: true });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ valid: false, errors: ["household: Required"] });
  });
});
