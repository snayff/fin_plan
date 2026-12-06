# Type Safety Policy

## ESLint Target

`@typescript-eslint/no-explicit-any` is `'error'` for all source files in `apps/backend` and `apps/frontend` (`eslint.config.js` in each app), and lint runs with `--max-warnings 0`. It is turned off only for test files (`*.test.ts(x)`, `src/test/**`), which stub Fastify, Prisma and DOM internals. Do not introduce `any` in source.

## Shared Schema Consumption

1. Zod schemas live in `packages/shared/src/schemas/` and are the single source of truth for request/response shapes.
2. API client methods use `unknown` for request bodies and derive response types from Zod-inferred types (`z.infer<typeof schema>`).
3. Never duplicate type definitions between frontend and backend — import from `@finplan/shared`.

## No `as any` Escapes

If a type doesn't fit, fix the type — don't cast. This applies everywhere, but is especially critical in:

- Auth middleware and token handling
- API client request/response flows
- Component data flows (props, state, context)

If a third-party library has incomplete types, create a proper type declaration file (`.d.ts`) rather than casting.

## Non-Null Assertions

Prefer early-return guards or nullish coalescing (`??`) over non-null assertions (`!`).

```typescript
// Prefer this:
if (!req.householdId) {
  throw new AuthenticationError("Missing household context");
}
const householdId = req.householdId;

// Over this:
const householdId = req.householdId!;
```

The one accepted exception: `req.householdId!` in route handlers where `authMiddleware` is guaranteed to have run in `preHandler`. This is a known-safe pattern documented in the authorisation model.

## TypeScript Compiler Settings

Strict mode is enabled with these additional flags:

- `noUnusedLocals` — no dead local variables
- `noUnusedParameters` — no dead parameters (prefix with `_` if intentionally unused)
- `noUncheckedIndexedAccess` — array/object index access returns `T | undefined`
