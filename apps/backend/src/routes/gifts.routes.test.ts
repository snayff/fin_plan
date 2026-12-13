import { describe, it, expect, mock } from "bun:test";
import {
  OVERSIZED_ID,
  itRejects,
  mockAuthModule,
  serviceMock,
  useRouteApp,
} from "../test/helpers/route-kit";

const giftsService = serviceMock({
  getPlannerSettings: { mode: "synced", syncedDiscretionaryItemId: null },
  openPlannerState: {},
  getPersonDetail: { person: {}, allocations: [] },
  getUpcoming: {},
  listPeopleForConfig: [],
  updatePerson: { id: "p1" },
  upsertAllocation: { id: "a1" },
  bulkUpsertAllocations: { count: 0 },
  setAnnualBudget: { annualBudget: 1000 },
  setMode: { mode: "synced" },
});
mock.module("../services/gifts.service.js", () => ({ giftsService }));
mockAuthModule();

const { giftsRoutes } = await import("./gifts.routes.js");

const api = useRouteApp(giftsRoutes, "/api/gifts", {
  mocks: [giftsService],
  auth: { role: "admin" },
});
const year = new Date().getFullYear();
const actor = expect.objectContaining({ householdId: "hh-1" });

describe("gifts.routes", () => {
  it("GET /settings returns mode and syncedDiscretionaryItemId", async () => {
    const res = await api.get("/api/gifts/settings");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ mode: "synced", syncedDiscretionaryItemId: null });
    expect(giftsService.getPlannerSettings).toHaveBeenCalledWith("hh-1");
  });

  it("GET /state opens the planner state for the current year by default", async () => {
    const res = await api.get("/api/gifts/state");
    expect(res.statusCode).toBe(200);
    expect(giftsService.openPlannerState).toHaveBeenCalledWith("hh-1", year, "user-1");
  });

  it("PUT /budget/:year forwards body", async () => {
    const res = await api.put(`/api/gifts/budget/${year}`, { annualBudget: 1500 });
    expect(res.statusCode).toBe(200);
    expect(giftsService.setAnnualBudget).toHaveBeenCalledWith(
      "hh-1",
      year,
      { annualBudget: 1500 },
      actor
    );
  });

  it("PUT /allocations/:personId/:eventId/:year upserts allocation", async () => {
    const res = await api.put(`/api/gifts/allocations/p1/e1/${year}`, { planned: 50 });
    expect(res.statusCode).toBe(200);
    expect(giftsService.upsertAllocation).toHaveBeenCalledWith(
      "hh-1",
      "p1",
      "e1",
      year,
      { planned: 50 },
      actor
    );
  });

  it("POST /allocations/bulk forwards cells", async () => {
    const res = await api.post("/api/gifts/allocations/bulk", {
      cells: [{ personId: "p1", eventId: "e1", year, planned: 10 }],
    });
    expect(res.statusCode).toBe(200);
    expect(giftsService.bulkUpsertAllocations).toHaveBeenCalled();
  });

  it("PUT /mode forwards mode", async () => {
    const res = await api.put("/api/gifts/mode", { mode: "independent" });
    expect(res.statusCode).toBe(200);
    expect(giftsService.setMode).toHaveBeenCalled();
  });

  it("GET /config/people accepts a valid filter value", async () => {
    const res = await api.get("/api/gifts/config/people?filter=household");
    expect(res.statusCode).toBe(200);
    expect(giftsService.listPeopleForConfig).toHaveBeenCalledWith("hh-1", "household", year);
  });

  itRejects(api, 400, [
    {
      method: "GET",
      url: `/api/gifts/people/${OVERSIZED_ID}`,
      name: "over-length id",
      notCalled: [giftsService.getPersonDetail],
    },
    {
      method: "PATCH",
      url: `/api/gifts/people/${OVERSIZED_ID}`,
      payload: { name: "New" },
      name: "over-length id",
      notCalled: [giftsService.updatePerson],
    },
    {
      method: "GET",
      url: "/api/gifts/config/people?filter=bogus",
      name: "invalid filter",
      notCalled: [giftsService.listPeopleForConfig],
    },
    // One year parser for every route: digits only, 2000–2100.
    ...["2024abc", "20.5", "1999", "2101", "abc"].map((y) => ({
      method: "GET" as const,
      url: `/api/gifts/upcoming?year=${y}`,
      name: "invalid year",
      notCalled: [giftsService.getUpcoming],
    })),
    {
      method: "PUT",
      url: "/api/gifts/budget/2024abc",
      payload: { annualBudget: 1 },
      name: "non-numeric year param",
      notCalled: [giftsService.setAnnualBudget],
    },
  ]);
});
