# Testing Readme

FinPlan uses a layered testing strategy across backend, frontend, and full-stack user journeys. Pick your layer based on what you're testing, then follow the linked doc for setup and patterns.

## Quick Decision Guide

| What I'm testing              | Layer   | Doc                                                |
| ----------------------------- | ------- | -------------------------------------------------- |
| Pure function / utility       | A       | [backend-testing.md](backend-testing.md)           |
| Zod schema contract           | B       | [backend-testing.md](backend-testing.md)           |
| Backend business logic        | C       | [backend-testing.md](backend-testing.md)           |
| Backend HTTP endpoint         | D       | [backend-testing.md](backend-testing.md)           |
| Response shape / API contract | B, D, E | [api-contract.md](api-contract.md)                 |
| Frontend component / page     | E       | [frontend-testing.md](frontend-testing.md)         |
| Full user journey in browser  | F       | [user-journey-testing.md](user-journey-testing.md) |
| E2E run/debug/triage          | —       | [e2e-testing.md](e2e-testing.md)                   |

## Run Commands

```bash
# Backend (Layers A, C, D) — custom isolated runner, required
cd apps/backend && bun scripts/run-tests.ts
cd apps/backend && bun scripts/run-tests.ts auth        # filter by pattern
cd apps/backend && bun scripts/run-tests.ts --coverage

# Shared schemas (Layer B)
cd packages/shared && bun run test

# Frontend (Layer E) — the same per-file isolated runner, several files at a time
cd apps/frontend && bun run test
cd apps/frontend && bun run test auth                   # filter by pattern
cd apps/frontend && bun run test --jobs=1               # one file at a time

# Type-check, test files included (each package's tsconfig.test.json)
bun run type-check

# All (via Turbo)
bun run test
```

## Safety Nets

- **Test files are type-checked.** Each package has a `tsconfig.test.json` that includes its tests, and `bun run type-check` (also the pre-push hook and CI) uses it. A fixture or mock that drifts from the real types fails type-check. The build configs still leave tests out.
- **Typed Prisma mock.** The backend's `prismaMock` is typed from the generated Prisma client; see [backend-testing.md](backend-testing.md).
- **Route auth.** `apps/backend/src/test/route-auth.test.ts` walks the registered route table and fails if a route other than the public allowlist (the list in `system/authorisation-model.md`) does not run `authMiddleware` or `userOnlyAuth` first. A new public route must be added to both.
- **One isolated runner.** `scripts/isolated-test-runner.ts` runs each test file in its own `bun test` process, because `mock.module()` leaks between files in one process. Each app's `scripts/run-tests.ts` only configures it: the backend runs files one at a time (its database tests share one database), the frontend runs half the machine's cores at a time (`--jobs=N` overrides). `--watch` re-runs the tests affected by each save.
- **No sleeps.** Wait for a condition (`findBy*`, `waitFor`) or use fake timers; never wait a fixed time or raise a timeout to make a test pass.
- **Honest coverage.** The coverage gate counts every source file, including those no test imports; see [dev-tooling.md](../dev-tooling.md).
