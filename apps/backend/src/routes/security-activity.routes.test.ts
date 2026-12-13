import { describe, it, expect, mock } from "bun:test";
import {
  itRequiresAuth,
  mockAuthModule,
  serviceMock,
  useRouteApp,
} from "../test/helpers/route-kit";

const activity = serviceMock({ querySecurityActivity: { entries: [], nextCursor: null } });
mock.module("../services/security-activity.service", () => activity);
mock.module("../config/database", () => ({ prisma: {} }));
mockAuthModule();

import { securityActivityRoutes } from "./security-activity.routes";

const api = useRouteApp(securityActivityRoutes, "/api", { mocks: [activity] });

const makeEntry = (overrides: Record<string, unknown> = {}) => ({
  id: "log-1",
  action: "LOGIN_SUCCESS",
  createdAt: "2024-01-15T10:00:00.000Z",
  metadata: null,
  ...overrides,
});

describe("GET /api/security-activity", () => {
  itRequiresAuth(api, [{ method: "GET", url: "/api/security-activity" }]);

  it("returns 200 with entries array when authenticated", async () => {
    const entries = [makeEntry(), makeEntry({ id: "log-2", action: "LOGOUT" })];
    activity.querySecurityActivity.mockResolvedValue({ entries, nextCursor: null });

    const res = await api.get("/api/security-activity");

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(Array.isArray(body.entries)).toBe(true);
    expect(body.entries).toHaveLength(2);
    expect(body.nextCursor).toBeNull();
  });

  it("returns 200 with nextCursor when more pages exist", async () => {
    activity.querySecurityActivity.mockResolvedValue({
      entries: [makeEntry()],
      nextCursor: "some-cursor",
    });

    const res = await api.get("/api/security-activity");

    expect(res.statusCode).toBe(200);
    expect(res.json().nextCursor).toBe("some-cursor");
  });

  // The service is only ever asked for the requesting user's events.
  it.each([
    ["", { userId: "user-1" }],
    ["?limit=10", { limit: 10 }],
    ["?cursor=abc123", { cursor: "abc123" }],
  ] as const)("query %p reaches the service as %o", async (query, expected) => {
    await api.get(`/api/security-activity${query}`);
    expect(activity.querySecurityActivity).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user-1", ...expected })
    );
  });
});
