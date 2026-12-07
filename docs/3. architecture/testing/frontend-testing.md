# Frontend Testing (Layer E)

## Layer E — Component / Page Tests

**When:** Testing a React component or page in isolation — rendering, interactions, loading/error states. HTTP calls are intercepted by MSW and return mock data.

**Files:** `*.test.tsx` beside the component or page

**Snippet** (illustrative — `MyPage`, its test id and its error text stand in for a real page):

```typescript
import { describe, it, expect, mock } from "bun:test";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import { setAuthenticated, mockUser } from "@/test/helpers/auth";
import { MyPage } from "./MyPage";

// Mock hooks when you want to control exact data or avoid real queries
mock.module("@/hooks/useWaterfall", () => ({
  useWaterfallSummary: () => ({
    data: undefined,
    isLoading: true,
    isError: false,
  }),
}));

describe("MyPage", () => {
  it("shows loading state", () => {
    setAuthenticated(mockUser, "test-token");
    renderWithProviders(<MyPage />);
    expect(screen.getByTestId("loading")).toBeTruthy();
  });

  it("shows error state when query fails", () => {
    // Override hook for this test only
    mock.module("@/hooks/useWaterfall", () => ({
      useWaterfallSummary: () => ({ data: undefined, isLoading: false, isError: true }),
    }));
    renderWithProviders(<MyPage />);
    expect(screen.getByText("Failed to load")).toBeTruthy();
  });
});
```

**Prefer mocking hooks over MSW** for component tests — it's faster and more explicit. Use MSW for service-layer tests where you want to test the full HTTP → parse → state cycle. Any request a test does make must have a handler: the defaults cover every read route, and `mockRoute` declares the rest.

---

## Infrastructure Reference

### `apps/frontend/src/test/setup.ts`

Global test setup — preloaded before every test file, after `src/test/happydom.ts` (which registers the happy-dom globals). Both `bunfig.toml` and the isolated runner (`scripts/run-tests.ts`) pass these preloads. It:

- Registers the `jest-dom` and `jest-axe` matchers
- Starts the MSW server with `onUnhandledRequest: "error"` (`beforeAll`)
- Resets handlers after each test (`afterEach`)
- Clears DOM body (`afterEach`)
- Resets `window.location.href` to prevent auth redirect bleed
- Clears the API client's CSRF token cache
- Resets the auth store to unauthenticated state
- Fails the test if a request reached no MSW handler, or a handler threw (`afterEach`)
- Closes MSW server (`afterAll`)

### `apps/frontend/src/test/msw/`

MSW is built from the shared API contract. The full guide is [api-contract.md](api-contract.md).

- `contract.ts`: `mockRoute(key, body)` and `mockError(key, status, message)`. The body is checked against the route's schema.
- `fixtures.ts`: wire-shaped fixtures for one household with one member and no data, plus item builders.
- `handlers.ts`: defaults for every read route. Writes have no default.
- `server.ts`: the server and `mswProblems`, the unhandled requests and failing handlers that `setup.ts` turns into test failures.

Per-test overrides go through `server.use(mockRoute(...))`, and the global setup resets them after each test:

```typescript
import { server } from "@/test/msw/server";
import { mockRoute } from "@/test/msw/contract";
import { emptyWaterfallFixture } from "@/test/msw/fixtures";

it("shows the surplus", () => {
  server.use(
    mockRoute("GET /api/waterfall", {
      ...emptyWaterfallFixture,
      surplus: { amount: 250, percentOfIncome: 10 },
    })
  );
  // render component...
});
```

### `apps/frontend/src/test/helpers/auth.ts`

```typescript
import { setAuthenticated, setUnauthenticated } from "@/test/helpers/auth";
import { mockUser } from "@/test/helpers/auth"; // the default GET /api/auth/me user

// Set auth store to authenticated state (required for protected pages)
setAuthenticated(mockUser, "test-token");

// Reset auth store
setUnauthenticated();
```

### `apps/frontend/src/test/helpers/render.tsx`

```typescript
import { renderWithProviders } from "@/test/helpers/render";

// Options: initialEntries (for router), queryClient (for shared state across renders)
renderWithProviders(<MyComponent />, { initialEntries: ["/waterfall"] });
```

Wraps `QueryClient` + `MemoryRouter`. `retry: false`, `gcTime: 0` — prevents background refetch noise in tests.

---

## Conventions for Adding New Tests

### Component / page test

1. Create `<ComponentName>.test.tsx` beside the component
2. Call `setAuthenticated(mockUser, "test-token")` if the component requires auth
3. `renderWithProviders(<ComponentName />)`
4. Mock hooks with `mock.module(...)` to control loading/error/data states
5. Use `server.use(mockRoute(...))` when you need to test the actual HTTP + parse cycle

### Waiting without sleeping

Tests never sleep on real time, and never raise `waitFor` or test timeouts to cover slow renders:

- For something that will appear, use `findBy*`; for something that will go, use `waitForElementToBeRemoved`.
- For debounces and scheduled work, use `jest.useFakeTimers()` from `bun:test` with `jest.advanceTimersByTime(...)`, and restore real timers in `afterEach`.
- For promise chains, flush with `act(async () => {})` or `await new Promise((r) => setImmediate(r))`, which `jest.useFakeTimers()` does not fake.
- Test files are type-checked: `bun run type-check` runs `tsc -p tsconfig.test.json`. Import from `bun:test`, not `vitest`.

### Adding MSW handlers for a new API route

1. Add the route to `apiContract` in the shared package (see [api-contract.md](api-contract.md)).
2. If it is a read route the app shell or a page loads, add a default with `mockRoute` to `handlers.ts`, with a fixture in `fixtures.ts`.
3. Otherwise, declare it in the tests that trigger it with `server.use(mockRoute(...))`.
