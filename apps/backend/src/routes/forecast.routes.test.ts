import { describe, it, expect, mock } from "bun:test";
import {
  itRejects,
  itRequiresAuth,
  mockAuthModule,
  serviceMock,
  useRouteApp,
} from "../test/helpers/route-kit";

const forecastService = serviceMock({
  getProjections: {
    netWorth: [{ year: 2026, nominal: 50000, real: 50000 }],
    surplus: [{ year: 2026, cumulative: 0 }],
    savings: [{ year: 2026, balance: 0 }],
    stocksAndShares: [{ year: 2026, balance: 0 }],
    retirement: [],
    monthlyContributionsByScope: { netWorth: 0, retirement: 0, savings: 0, stocksAndShares: 0 },
  },
});
mock.module("../services/forecast.service", () => ({ forecastService }));
mock.module("../config/database", () => ({ prisma: {} }));
mockAuthModule();

import { forecastRoutes } from "./forecast.routes";

const api = useRouteApp(forecastRoutes, "/api/forecast", { mocks: [forecastService] });

describe("GET /api/forecast", () => {
  itRequiresAuth(api, [{ method: "GET", url: "/api/forecast?horizonYears=10" }]);
  itRejects(api, 400, [
    { method: "GET", url: "/api/forecast?horizonYears=7", name: "invalid horizonYears" },
    { method: "GET", url: "/api/forecast", name: "horizonYears missing" },
  ]);

  it("returns 200 with projection data for valid horizonYears", async () => {
    const res = await api.get("/api/forecast?horizonYears=10");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveProperty("netWorth");
    expect(res.json()).toHaveProperty("surplus");
    expect(res.json()).toHaveProperty("retirement");
  });

  it("calls forecastService with the correct horizonYears", async () => {
    await api.get("/api/forecast?horizonYears=20");
    expect(forecastService.getProjections).toHaveBeenCalledWith("hh-1", 20);
  });
});
