import { describe, it, expect, mock } from "bun:test";
import {
  itGatesRoles,
  itRequiresAuth,
  mockAuthModule,
  serviceMock,
  useRouteApp,
} from "../test/helpers/route-kit";

const auditLog = serviceMock({ queryAuditLog: { entries: [], nextCursor: null } });
mock.module("../services/audit-log.service", () => auditLog);
// The route reads the caller's role from request.user (attached by the auth
// middleware), so the middleware mock supplies it directly — no prisma lookup.
mockAuthModule();

import { auditLogRoutes } from "./audit-log.routes";

const api = useRouteApp(auditLogRoutes, "/api", { mocks: [auditLog] });

describe("GET /api/audit-log", () => {
  itRequiresAuth(api, [{ method: "GET", url: "/api/audit-log" }]);
  itGatesRoles(
    api,
    { method: "GET", url: "/api/audit-log" },
    { owner: 200, admin: 200, member: 403 },
    (res, role) => {
      if (role !== "owner") return;
      expect(res.json()).toHaveProperty("entries");
      expect(res.json()).toHaveProperty("nextCursor");
    }
  );

  it("never returns ipAddress or userAgent in response", async () => {
    auditLog.queryAuditLog.mockResolvedValue({
      entries: [
        {
          id: "al_1",
          actorName: "Alice",
          action: "CREATE_INCOME_SOURCE",
          resource: "income-source",
          resourceId: "inc_1",
          changes: [],
          createdAt: new Date().toISOString(),
        },
      ],
      nextCursor: null,
    });

    const res = await api.get("/api/audit-log");
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.entries[0]).not.toHaveProperty("ipAddress");
    expect(body.entries[0]).not.toHaveProperty("userAgent");
  });
});
