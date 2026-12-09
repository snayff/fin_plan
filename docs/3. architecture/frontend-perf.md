# Frontend Performance Budget

Two CI gates run on every PR against `stage`, and on pushes to `stage` and `production`, to catch bundle bloat and runtime-perf regressions before they reach production.

---

## What the gates measure

### Bundle size — `size-limit` and the route budget

`bun run size` runs two checks against the built `dist/`. Both fail the job when a limit is exceeded.

**`size-limit`** measures single files against the limits in `apps/frontend/package.json` (`"size-limit"` field):

| Entry                | Files                                 | Measured (Dec 2026) | Limit  |
| -------------------- | ------------------------------------- | ------------------- | ------ |
| Entry JS             | `dist/assets/entry-*.js`, gzip        | 62.5 KB             | 66 KB  |
| React vendor chunk   | `dist/assets/react-*.js`, gzip        | 60.3 KB             | 64 KB  |
| Charts vendor chunk  | `dist/assets/charts-*.js`, gzip       | 84.9 KB             | 90 KB  |
| Shared schemas (zod) | `dist/assets/schemas-*.js`, gzip | 14.2 KB           | 15 KB  |
| CSS                  | `dist/assets/*.css`, gzip             | 13.6 KB             | 15 KB  |
| Self-hosted fonts    | `dist/assets/*.woff2`, as served      | 84.6 KB             | 90 KB  |

The entry chunk is named `entry-[hash].js` (`entryFileNames` in `vite.config.ts`), because Rollup names several shared chunks `index-*` too and a glob on `index-*` would sum them. `size-limit` reports kB of 1,000 bytes.

**`scripts/route-size.ts`** checks what a cold load of each route downloads: the entry chunk and its static imports, plus the page chunk and its static imports, gzip, read from Vite's build manifest (`dist/.vite/manifest.json`). It also fails if the `charts` chunk is on the first load of a route that draws no recharts chart.

| Route        | First-load JS (Dec 2026) | Limit  | Must not load |
| ------------ | ------------------------ | ------ | ------------- |
| `/login`     | 124.9 KB                 | 134 KB | `charts`      |
| `/overview`  | 224.6 KB                 | 240 KB | `charts`      |
| `/income`    | 232.8 KB                 | 250 KB | `charts`      |
| `/waterfall` | 156.9 KB                 | 168 KB | `charts`      |
| `/forecast`  | 293.8 KB                 | 315 KB |               |

Before these changes, every page loaded the charts chunk with the entry: `/login` cost 246.5 KB, `/overview` 335.5 KB and `/income` 353.5 KB.

The limits are the measured sizes plus about 5–7% headroom. They are ceilings, not targets.

### How first load is kept small

- **Every page is lazy.** `src/pageModules.ts` holds a dynamic import per page; `App.tsx` wraps each in `React.lazy`.
- **Two vendor chunks.** `manualChunks` in `vite.config.ts` puts the React runtime and router in `react`, and recharts with the d3 modules it uses in `charts`. Everything else is left to Rollup, so it ships with the page that uses it. `onlyExplicitManualChunks` stops Rollup from moving the dependencies of a manual chunk into it (it used to pull `clsx` into `charts`, which put the whole chart chunk on every page). zod and the shared schemas stay in their own shared chunk, which `chunkFileNames` always names `schemas` (Rollup would otherwise name it after whichever module it picks, so the name drifted as modules joined it).
- **No chart library for small charts.** The overview and tier sparklines (`SummarySparkline.tsx`) are plain SVG with a hand-written monotone curve. The Overview doughnut uses `d3-shape` only. The Overview item panel lazy-loads `HistoryChart`, the one recharts user on that page.
- **The search palette loads on first open.** `Layout.tsx` lazy-loads `SearchPalette` (cmdk, the search hooks and the help-content matcher) the first time it is opened.
- **Self-hosted fonts.** The three typefaces are subset variable woff2 files in `src/assets/fonts/` (see its README), declared in `src/index.css` with `font-display: swap`. `index.html` preloads the three upright faces; the italic face loads only when italic text appears.
- **No cold-start waterfall.** `index.html` preloads the CSRF token the start-up refresh needs. The refresh response carries the user, so there is no follow-up `GET /me`. `main.tsx` starts the current URL's page chunk download alongside the refresh (`preloadRoute`). See `system/auth-session-lifecycle.md`.
- **Caching and compression in production.** `apps/frontend/nginx.conf` serves `/assets/*` (content-hashed) with `Cache-Control: public, max-age=31536000, immutable`, and `index.html` and other routes with `no-cache`. A missing asset is a 404, not `index.html`. JS, CSS, SVG and JSON are gzipped; API responses are not, so responses carrying tokens are never compressed. The stock nginx image has no brotli module.
- **Stale tabs recover.** After a deploy, an open tab asks for chunk names that no longer exist. Vite fires `vite:preloadError`, and `src/lib/chunkReload.ts` reloads the page once (at most once a minute, so a genuinely missing chunk shows the error boundary instead of looping).

### Lighthouse — `@lhci/cli`

Runs 3 Lighthouse audits per URL in mobile-simulated mode (360×640 mobile screen, simulated slow-4G throttling of 150 ms RTT and ~1.6 Mbps, 4× CPU slowdown), takes the median run, and asserts:

- **Performance ≥ 0.85** (85/100) for `/overview` and `/waterfall`, and **≥ 0.90** for `/login`
- **Accessibility ≥ 0.95** (95/100)

Measured locally against a production build (Dec 2026, median of 3), with the `stage` build before these changes for comparison:

| Route        | Performance before → after | LCP before → after | Accessibility |
| ------------ | -------------------------- | ------------------ | ------------- |
| `/login`     | 86 → 96                    | 3.3 s → 2.5 s      | 100           |
| `/overview`  | 81 → 93                    | 2.9 s → 2.8 s      | 100           |
| `/waterfall` | 84 → 94                    | 3.8 s → 2.8 s      | 100           |

The floors sit 6–8 points under those medians to absorb CI runner variance; single runs vary by up to 10 points.

Three routes are audited, in two runs that share the same settings:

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

**Route budget failure:**

```
FAIL /overview    251.3 KB / 240 KB  loads forbidden chunk: charts
```

A forbidden chunk means a page on that route now imports recharts (or something else that pulls the `charts` chunk) statically. Lazy-load the chart component, as `ItemDetailPanel.tsx` does for `HistoryChart`.

**LHCI failure:**

```
  × categories:performance failure for minScore assertion
      expected: >=0.85
      found: 0.61
```

Check the uploaded HTML report (available as a workflow artifact on the failed CI run) for the full audit with diagnostics.

---

## Bumping the budget

Both gates are intentional: size limits are ceilings and LHCI scores are floors. If a PR legitimately increases the bundle (new feature, necessary dependency) or shifts a Lighthouse score, raise the limit in the relevant config file as part of the same PR. The diff is the change record — reviewers see and approve the bump explicitly.

**Bumping size-limit:** edit the `"limit"` field in `apps/frontend/package.json` → `"size-limit"` array.

**Bumping a route budget:** edit `limitKb` in `BUDGETS` at the top of `apps/frontend/scripts/route-size.ts`. Adding a route there is how a new page gets a budget.

**Bumping LHCI floors:** edit `"minScore"` values in `apps/frontend/lighthouserc.json`. `lighthouserc.login.cjs` inherits them, except its own higher Performance floor.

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
| Bundle size    | size-limit + `scripts/route-size.ts`     | Heavy dependency imports, missing code-split          |
| Runtime perf   | LHCI Performance                         | JS parse/execute time, render-blocking resources      |
