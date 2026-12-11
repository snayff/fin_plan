# The API Contract

One map, `apiContract` in `packages/shared/src/schemas/api-contract.ts`, names every backend route and the schema of its success body. The backend tests check real responses against it, and the frontend's MSW handlers are built from it. A response shape can no longer drift between the backend, the frontend's types and the test fixtures without a test failing.

## The map

```typescript
export const apiContract = {
  "GET /api/settings": householdSettingsResponseSchema,
  "PATCH /api/settings": householdSettingsResponseSchema,
  "GET /api/waterfall/income": list(incomeSourceResponseSchema),
  "DELETE /api/waterfall/income/:id": noContent,
  // …every route
} as const satisfies Record<string, z.ZodTypeAny>;

export type ApiRoute = keyof typeof apiContract;
export type ApiResponse<K extends ApiRoute> = z.infer<(typeof apiContract)[K]>;
```

- **Keys** are `"METHOD /path/:param"`, spelt exactly as the backend registers the route (param names included).
- **Values** are the response schemas in `responses.ts`. They are `.strict()`, so an extra field fails as well as a missing one.
- **Wire types, not database types.** Dates are ISO strings (`isoDatetime`), and computed calendar dates are `YYYY-MM-DD` (`calendarDate`). The backend services keep their Prisma `Date` types; the shared types describe what arrives over HTTP.
- **Routes return the bare record or list.** A route with no result answers 204, marked `noContent` (`z.undefined()`).
- **Error bodies** (4xx/5xx) always match `errorResponseSchema`: `{ error: { code, message, statusCode?, details? } }`.

The frontend's response types are inferred from these schemas (`UserResponse`, `HouseholdDetailResponse`, `IncomeSourceResponse`, …). The services in `apps/frontend/src/services` use them directly, so there is one type per entity on the wire. Don't declare a local interface for a response.

## Backend: every response is checked

| File                                                          | What it does                                                                                                                                                                                                                                                |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/backend/src/test/helpers/contract.ts`                   | `enforceContract(app)` wraps `app.inject`. It matches each request to its contract key and parses a 2xx body with that key's schema, and a 4xx/5xx body with `errorResponseSchema`. A violation, or a 2xx from a route the contract doesn't name, throws.   |
| `apps/backend/src/test/api-contract.test.ts`                  | Coverage: builds the app with an `onRoute` hook (`buildAppWithRouteList()`) and asserts the registered routes and the contract keys are the same set.                                                                                                       |
| `apps/backend/src/test/journeys/api-contract.journey.test.ts` | Calls every route, against the real test database, through `ApiTestClient` (`helpers/api-client.ts`: cookie jar, CSRF and bearer token). It ends by asserting that every key was called, apart from the short `NOT_CALLED` list (each entry with a reason). |

Every journey test calls `enforceContract(app)` right after `buildApp()`, so each response a journey sees is checked too.

**Adding a route:**

1. Add its response schema to `responses.ts` (strict, wire types).
2. Add the key to `apiContract`. Until you do, the coverage test fails.
3. Call it in `api-contract.journey.test.ts`. Until you do, that journey fails.

## Frontend: MSW built from the contract

| File                                     | What it does                                                                                                                                                                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/frontend/src/test/msw/contract.ts` | `mockRoute(key, body, { status? })` builds a handler for a contract key, and parses the body against the key's schema each time it is served. `mockError(key, status, message, code?)` serves the error shape. `parseFor(key, body)` validates a body. |
| `apps/frontend/src/test/msw/fixtures.ts` | Wire-shaped fixtures: one household with one member and no data, and builders (`incomeSourceFixture`, `committedItemFixture`, `discretionaryItemFixture`, `reviewSessionFixture`, …). Each is parsed when the module loads.                            |
| `apps/frontend/src/test/msw/handlers.ts` | Default handlers: every read route, answering for that empty household. Writes have no default.                                                                                                                                                        |
| `apps/frontend/src/test/msw/server.ts`   | The server, plus `mswProblems`, which collects unhandled requests and handlers that threw.                                                                                                                                                             |

**Unhandled requests fail the test.** `setup.ts` starts MSW with `onUnhandledRequest: "error"`, and its `afterEach` fails the test if a request reached no handler, or if a handler threw (for example a fixture that no longer matches its schema). A test that triggers a write declares it:

```typescript
import { server } from "@/test/msw/server";
import { mockRoute, mockError } from "@/test/msw/contract";
import { committedItemFixture } from "@/test/msw/fixtures";

server.use(
  mockRoute("GET /api/waterfall/committed", [
    committedItemFixture({ id: "c-1", name: "Council Tax", amount: 180 }),
  ]),
  mockRoute("POST /api/waterfall/committed/:id/confirm", ({ params }) =>
    committedItemFixture({ id: String(params.id), name: "Council Tax" })
  ),
  mockRoute("DELETE /api/waterfall/committed/:id", undefined) // 204
);

server.use(mockError("PATCH /api/settings", 400, "Invalid value", "VALIDATION_ERROR"));
```

Don't write a raw `http.get(...)` override: its body isn't checked. If a route has no contract key, add one in the shared package first.
