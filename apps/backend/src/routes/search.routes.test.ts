import { describe, it, expect, mock } from "bun:test";
import {
  itRejects,
  itRequiresAuth,
  mockAuthModule,
  serviceMock,
  useRouteApp,
} from "../test/helpers/route-kit";

const searchService = serviceMock({ search: { results: [] } });
mock.module("../services/search.service", () => ({ searchService }));
mock.module("../config/database", () => ({ prisma: {} }));
mockAuthModule();

import { searchRoutes } from "./search.routes";

const api = useRouteApp(searchRoutes, "/api/search", { mocks: [searchService] });

describe("GET /api/search", () => {
  itRequiresAuth(api, [{ method: "GET", url: "/api/search?q=x" }]);
  itRejects(api, 400, [{ method: "GET", url: "/api/search?q=", name: "empty query" }]);

  it("passes req.householdId (not client input) to the service", async () => {
    searchService.search.mockResolvedValue({
      results: [
        {
          kind: "income_source",
          id: "i1",
          name: "Salary",
          subtitle: "Income · Source",
          route: "/income",
          focusId: "i1",
        },
      ],
    });

    const res = await api.get("/api/search?q=salary");

    expect(res.statusCode).toBe(200);
    expect(searchService.search).toHaveBeenCalledWith("hh-1", "salary");
    const body = res.json();
    expect(body.results).toHaveLength(1);
    expect(body.results[0].kind).toBe("income_source");
  });
});
