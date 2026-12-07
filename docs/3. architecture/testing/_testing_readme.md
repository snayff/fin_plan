# Testing Readme

FinPlan uses a layered testing strategy across backend, frontend, and full-stack user journeys. Pick your layer based on what you're testing, then follow the linked doc for setup and patterns.

## Quick Decision Guide

| What I'm testing             | Layer | Doc                                                |
| ---------------------------- | ----- | -------------------------------------------------- |
| Pure function / utility      | A     | [backend-testing.md](backend-testing.md)           |
| Zod schema contract          | B     | [backend-testing.md](backend-testing.md)           |
| Backend business logic       | C     | [backend-testing.md](backend-testing.md)           |
| Backend HTTP endpoint        | D     | [backend-testing.md](backend-testing.md)           |
| Response shape / API contract | B, D, E | [api-contract.md](api-contract.md)               |
| Frontend component / page    | E     | [frontend-testing.md](frontend-testing.md)         |
| Full user journey in browser | F     | [user-journey-testing.md](user-journey-testing.md) |
| E2E run/debug/triage         | —     | [e2e-testing.md](e2e-testing.md)                   |

## Run Commands

```bash
# Backend (Layers A, C, D) — custom isolated runner, required
cd apps/backend && bun scripts/run-tests.ts
cd apps/backend && bun scripts/run-tests.ts auth        # filter by pattern
cd apps/backend && bun scripts/run-tests.ts --coverage

# Shared schemas (Layer B)
cd packages/shared && bun run test

# Frontend (Layer E) — also a per-file isolated runner (scripts/run-tests.ts)
cd apps/frontend && bun run test
cd apps/frontend && bun run test auth                   # filter by pattern

# All (via Turbo)
bun run test
```
