# Frontend Performance Budget

Two CI gates run on every PR against `stage`, and on pushes to `stage` and `production`, to catch bundle bloat and runtime-perf regressions before they reach production.

---

## What the gates measure

### Bundle size — `size-limit`

Measures the gzip size of the built `dist/assets/` chunks against hard limits defined in `apps/frontend/package.json` (`"size-limit"` field).

Two entries are tracked:

- **Entry JS** — `dist/assets/index-*.js` (all entry chunks combined, gzip). Current limit: **150 KB**.
- **Charts vendor chunk** — `dist/assets/charts-*.js` (recharts + d3, isolated via `build.rollupOptions.output.manualChunks` in `vite.config.ts`). Current limit: **118 KB**.

These limits were set at ~baseline + 10% headroom. They are ceilings, not targets.

The manual vendor split keeps the heavy chart stack (`recharts` + `d3-shape`) and the React runtime (`react`, `react-dom`, `react-router-dom`) in their own long-lived chunks, so a change to app code does not invalidate the large, rarely-changing chart bundle.

### Lighthouse — `@lhci/cli`

Runs 3 Lighthouse audits per URL in mobile-simulated mode (360×640 mobile screen, simulated slow-4G throttling of 150 ms RTT and ~1.6 Mbps, 4× CPU slowdown), takes the median run, and asserts:

- **Performance ≥ 0.75** (75/100)
- **Accessibility ≥ 0.95** (95/100)

Three routes are audited, in two runs that share the same settings and budgets:

- **`lhci:login`** (`lighthouserc.login.cjs`) audits `/login` signed out.
- **`lhci:app`** (`lighthouserc.json`) runs `lhci-login.cjs` to sign in first, then audits `/overview` and `/waterfall`. `/login` can't be in this run: once signed in, it redirects to `/overview`.

`bun run lhci` runs both.

---

## Running locally

### Bundle size check

```bash
# from apps/frontend (dist must already exist)
cd apps/frontend && bun run build
bun run size
```

Output shows each entry's current size vs. limit. Exits non-zero if any limit is exceeded.

### Lighthouse CI

The full stack must be running with test data seeded. `bun run start` does both: the backend container applies migrations and runs the seed on every start.

```bash
# Terminal 1 — start postgres + backend + frontend
bun run start

# Terminal 2 — run LHCI
cd apps/frontend && bun run lhci
```

With the Docker stack, LHCI audits the Vite dev server, which is unminified, so Performance scores read lower than in CI. CI audits a production build served by `vite preview` (see the `frontend-perf-lhci` job in `.github/workflows/ci.yml`). To match CI, stop the Docker frontend, run `bun run build` in `apps/frontend`, then serve it with `bunx vite preview` at the URL that `lighthouserc.json` expects.

Reports are written to `apps/frontend/.lighthouseci/` and, for `/login`, `apps/frontend/.lighthouseci/login/` (both gitignored). Open the HTML files for the full Lighthouse report.

---

## Interpreting output

**size-limit failure:**

```
Package size limit has exceeded by 12.3 kB
Size limit: 146 kB
Size:       158.3 kB  gzipped
```

Find the regression with `bun run build` and inspect `dist/assets/` to identify the new/changed chunk.

**LHCI failure:**

```
  × categories:performance failure for minScore assertion
      expected: >=0.75
      found: 0.61
```

Check the uploaded HTML report (available as a workflow artifact on the failed CI run) for the full audit with diagnostics.

---

## Bumping the budget

Both gates are intentional: size limits are ceilings and LHCI scores are floors. If a PR legitimately increases the bundle (new feature, necessary dependency) or shifts a Lighthouse score, raise the limit in the relevant config file as part of the same PR. The diff is the change record — reviewers see and approve the bump explicitly.

**Bumping size-limit:** edit the `"limit"` field in `apps/frontend/package.json` → `"size-limit"` array.

**Bumping LHCI floors:** edit `"minScore"` values in `apps/frontend/lighthouserc.json`. `lighthouserc.login.cjs` inherits them.

There is no `[skip ci]` mechanism for these gates. The bump PR is the intended escape hatch.

---

## Test credentials (LHCI only)

The LHCI CI job seeds the test database via `bun run db:seed` (which calls `apps/backend/src/db/seed.ts`). This creates:

- Email: `owner@finplan.test`
- Password: `BrowserTest123!`

These are CI-scoped test credentials. They do not match any production environment and should never be used outside of dev/CI databases.

---

## Coordination with other test layers

| Layer          | Tool                                     | What it catches                                       |
| -------------- | ---------------------------------------- | ----------------------------------------------------- |
| Component a11y | jest-axe via `expectNoA11yViolations`    | Missing ARIA in isolated component DOM (happy-dom)    |
| Route a11y     | LHCI                                     | Contrast failures + full DOM cascade in real Chromium |
| Bundle size    | size-limit                               | Heavy dependency imports, missing code-split          |
| Runtime perf   | LHCI Performance                         | JS parse/execute time, render-blocking resources      |
