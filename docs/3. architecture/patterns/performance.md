# Performance Patterns

Two classes of performance problem to keep in mind as the app grows: N+1 queries and bundle bloat.

---

## 1. N+1 Query Anti-Patterns

### The Problem

Aggregation endpoints are prone to firing one query per data point instead of fetching everything upfront and computing in memory.

**Historic examples (pre-rebuild).** These functions and the `Transaction` model no longer exist, but they show the shape of the problem:

- `getNetWorthTrend` — for each of N month-end dates, fired 3 separate DB queries. For 6 months: 18 queries.
- `calculateAccountsBalanceHistory` — nested loop: one query per account per weekly snapshot. For 3 accounts × 13 snapshots: 39 queries.

### The Fix

**Fetch all required data upfront in a small number of queries, then compute per-unit values in memory (JS/TS).**

```
Bad:  for each month → query DB for that month's data     → O(N) queries
Good: query DB once for all months → filter in JS per month → O(1) queries
```

For a history or trend over many records:

- Fetch every row you need (for example all balance rows for the household's accounts) in **one** `findMany`.
- In memory, group by record id and filter by date to get each value at each point.

### DB Aggregation

When a trend only needs totals, prefer letting the database aggregate (`groupBy`, or `$queryRaw` with `GROUP BY`) over fetching full rows and grouping in JS. The database then returns one row per group regardless of volume.

### Indexes

Make sure every column pair you filter on together (for example a foreign key plus a date range) has a composite `@@index` in `schema.prisma`. Without it, PostgreSQL scans every row for the household.

---

## 2. Frontend Code Splitting

### The Problem

Statically importing all page components in `App.tsx` forces every page's dependencies (Recharts, D3, Framer Motion) to be parsed before the app can render anything.

### The Fix (in place)

Every page is imported with `lazy()` in `App.tsx`:

```tsx
const OverviewPage = lazy(() => import("./pages/OverviewPage"));
```

Each route group (auth pages, the main app layout, `/welcome`, the design page) sits inside its own `<Suspense fallback={<PageLoader />}>` boundary. Each page manages its own loading skeleton.

On top of the per-page chunks, `vite.config.ts` (`build.rollupOptions.output.manualChunks`) forces two shared vendor chunks:

- `react` — `react`, `react-dom`, `react-router-dom`
- `charts` — `recharts`, `d3-shape`

Size budgets for the entry and `charts` chunks are in [frontend-perf.md](../frontend-perf.md).

### Outcome

The app shell (layout, auth store, router, TanStack Query) loads first. Recharts, D3 and Framer Motion load only when the user first opens a page that uses them.
