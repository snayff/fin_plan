// apps/frontend/src/test/mockApi.ts
//
// Unit-test stand-in for the contract client. `mockApi()` replaces `api()`
// from @/lib/api with a mock that answers by contract key, and returns it so a
// test can assert the route and options a hook called it with:
//
//   const api = mockApi({ "GET /api/settings": settingsFixture });
//   const { useSettings } = await import("./useSettings");
//   ...
//   expect(api).toHaveBeenCalledWith("PATCH /api/settings", { body: { ... } });
//
// Call it at module top level, before importing the code under test. The rest
// of @/lib/api (ApiError, apiClient) stays real. Component tests that want the
// wire shape checked should use MSW (`server.use(mockRoute(...))`) instead.
import { mock } from "bun:test";
import type { ApiRoute } from "@finplan/shared";
import * as real from "@/lib/api";

type Answer = unknown;
type Responses = Partial<Record<ApiRoute, Answer | ((opts: any) => Answer)>>;

export function mockApi(responses: Responses = {}) {
  const api = mock(async (key: ApiRoute, opts?: any): Promise<any> => {
    const answer = responses[key];
    return typeof answer === "function" ? (answer as (o: unknown) => Answer)(opts) : answer;
  });
  mock.module("@/lib/api", () => ({ ...real, api }));
  return api;
}
