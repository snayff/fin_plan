import { describe, it, expect, mock } from "bun:test";
import {
  itGatesRoles,
  itRejects,
  itRequiresAuth,
  mockAuthModule,
  serviceMock,
  useRouteApp,
} from "../test/helpers/route-kit";

const mockSettings = {
  id: "s-1",
  householdId: "hh-1",
  surplusBenchmarkPct: 10,
  isaAnnualLimit: 20000,
  stalenessThresholds: {},
};

// updateSettings echoes the patch over the stored settings.
const settingsService = serviceMock({
  getSettings: mockSettings,
  updateSettings: (_householdId: string, data: object) =>
    Promise.resolve({ ...mockSettings, ...data }),
});
mock.module("../services/settings.service", () => ({ settingsService }));
// The growth-rate gate reads the caller's role from request.user (attached by
// the auth middleware), so the middleware mock supplies it directly.
mockAuthModule();

import { settingsRoutes } from "./settings.routes";

const api = useRouteApp(settingsRoutes, "/api/settings", { mocks: [settingsService] });

describe("/api/settings", () => {
  itRequiresAuth(api, [
    { method: "GET", url: "/api/settings" },
    { method: "PATCH", url: "/api/settings", payload: { surplusBenchmarkPct: 15 } },
  ]);
  itRejects(api, 400, [
    {
      method: "PATCH",
      url: "/api/settings",
      payload: { surplusBenchmarkPct: 200 },
      name: "invalid surplusBenchmarkPct",
    },
  ]);

  it("GET returns 200 with settings when authenticated", async () => {
    const res = await api.get("/api/settings");
    expect(res.statusCode).toBe(200);
    expect(res.json().surplusBenchmarkPct).toBe(10);
  });

  it("PATCH returns 200 with updated settings", async () => {
    const res = await api.patch("/api/settings", { surplusBenchmarkPct: 15 });
    expect(res.statusCode).toBe(200);
    expect(res.json().surplusBenchmarkPct).toBe(15);
  });
});

describe("PATCH /api/settings — growth rate role gate", () => {
  const patch = (payload: object) => ({ method: "PATCH" as const, url: "/api/settings", payload });

  for (const field of ["savingsRatePct", "investmentRatePct", "currentRatePct"]) {
    itGatesRoles(api, patch({ [field]: 5 }), { owner: 200, admin: 200, member: 403 });
  }
  for (const field of ["propertyRatePct", "vehicleRatePct", "otherAssetRatePct"]) {
    itGatesRoles(api, patch({ [field]: 4 }), { member: 403 });
  }
  // Non-growth-rate fields are open to every role.
  itGatesRoles(api, patch({ surplusBenchmarkPct: 15 }), { member: 200 });
});
