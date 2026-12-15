# The API Contract

One map, `apiContract` in `packages/shared/src/schemas/api-contract.ts`, names every backend route with the schemas of its inputs and its success body. The backend registers and validates its routes from it, the frontend calls them through it, the backend tests check real responses against it, and the frontend's MSW handlers are built from it. A path, an input or a response shape can no longer drift between the backend, the frontend and the test fixtures without a type error or a failing test.

## The map

```typescript
export const apiContract = {
  "GET /api/settings": { res: householdSettingsResponseSchema },
  "PATCH /api/settings": { res: householdSettingsResponseSchema, body: updateSettingsSchema },
  "GET /api/waterfall/income": { res: list(incomeSourceResponseSchema) },
  "DELETE /api/waterfall/income/:id": { res: noContent, params: idParamSchema },
  // …every route
} as const satisfies Record<string, ApiContractEntry>;

export type ApiRoute = keyof typeof apiContract;
export type ApiResponse<K extends ApiRoute> = z.infer<(typeof apiContract)[K]["res"]>;
// ApiInput<K, "params" | "query" | "body">: what the client sends
// ApiParsed<K, "params" | "query" | "body">: what the backend handler receives
```

- **Keys** are `"METHOD /path/:param"`, spelt exactly as the backend registers the route (param names included).
- **`res`** is the response schema from `responses.ts`. Response schemas are `.strict()`, so an extra field fails as well as a missing one.
- **`params`, `query`, `body`** are the input schemas the route validates. A route without one takes none, or reads it raw (the import routes take an unvalidated export file).
- **Wire types, not database types.** Dates are ISO strings (`isoDatetime`), and computed calendar dates are `YYYY-MM-DD` (`calendarDate`). The backend services keep their Prisma `Date` types; the shared types describe what arrives over HTTP.
- **Routes return the bare record or list.** A route with no result answers 204, marked `noContent` (`z.undefined()`).
- **Error bodies** (4xx/5xx) always match `errorResponseSchema`: `{ error: { code, message, statusCode?, details? } }`.

The frontend's response types are inferred from these schemas (`UserResponse`, `HouseholdDetailResponse`, `IncomeSourceResponse`, …), so there is one type per entity on the wire. Don't declare a local interface for a response.

## Using it

**Backend.** Routes are registered with `defineRoute` (`apps/backend/src/lib/define-route.ts`). It takes the full contract key, registers the path relative to the plugin prefix, and parses `params`, `query` and `body` before the handler runs. A `ZodError` reaches the error handler as a 400. Auth, rate limits and other route options are passed as usual:

```typescript
defineRoute(fastify, "PATCH /api/settings", pre, async ({ req, body }) =>
  settingsService.updateSettings(req.householdId!, body, actorCtx(req))
);
```

**Frontend.** `api()` (`apps/frontend/src/lib/api.ts`) calls a route by its key. Params, query and body are typed from the contract, and so is the result. There is no per-domain service layer:

```typescript
api("PATCH /api/waterfall/income/:id", { params: { id }, body: data });
api("GET /api/gifts/state", { query: { year } }); // empty query values are left out
```

In hook and component unit tests, `mockApi({ key: answer })` (`src/test/mockApi.ts`) replaces `api()` with a mock that answers by key. Use MSW (below) when a test should check the wire shape.

## Backend: every response is checked

| File                                                          | What it does                                                                                                                                                                                                                                                |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/backend/src/test/helpers/contract.ts`                   | `enforceContract(app)` wraps `app.inject`. It matches each request to its contract key and parses a 2xx body with that key's schema, and a 4xx/5xx body with `errorResponseSchema`. A violation, or a 2xx from a route the contract doesn't name, throws.   |
| `apps/backend/src/test/api-contract.test.ts`                  | Coverage: builds the app with an `onRoute` hook (`buildAppWithRouteList()`) and asserts the registered routes and the contract keys are the same set.                                                                                                       |
| `apps/backend/src/test/journeys/api-contract.journey.test.ts` | Calls every route, against the real test database, through `ApiTestClient` (`helpers/api-client.ts`: cookie jar, CSRF and bearer token). It ends by asserting that every key was called, apart from the short `NOT_CALLED` list (each entry with a reason). |

Every journey test calls `enforceContract(app)` right after `buildApp()`, so each response a journey sees is checked too.

**Adding a route:**

1. Add its response schema to `responses.ts` (strict, wire types). Compose it from existing schemas where the fields are the same.
2. Add the key to `apiContract`, with its input schemas, and register the route with `defineRoute`. Until the key exists, the route won't compile, and a route registered any other way fails the coverage test.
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
