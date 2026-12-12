/**
 * Per-route first-load budget: the gzip size of the JS a cold load of each
 * route downloads (the entry chunk and its static imports, plus the page's
 * chunk and its static imports), read from Vite's build manifest. size-limit
 * checks single chunks; this checks what a user actually pays per route, and
 * that the chart library stays off the routes that don't draw a chart.
 *
 * Run after `bun run build`: `bun scripts/route-size.ts` (part of `bun run size`).
 * Budgets and how to bump them: docs/3. architecture/frontend-perf.md.
 */

import { readFileSync } from "fs";
import { gzipSync } from "zlib";
import { join } from "path";

interface ManifestChunk {
  file: string;
  name?: string;
  src?: string;
  isEntry?: boolean;
  imports?: string[];
}

interface RouteBudget {
  route: string;
  page: string;
  limitKb: number;
  /** Manifest chunk names that must not be on this route's first load. */
  forbid?: string[];
}

// Measured on the build that set them, plus about 7% headroom.
const BUDGETS: RouteBudget[] = [
  { route: "/login", page: "src/pages/auth/LoginPage.tsx", limitKb: 134, forbid: ["charts"] },
  { route: "/overview", page: "src/pages/OverviewPage.tsx", limitKb: 240, forbid: ["charts"] },
  { route: "/income", page: "src/pages/IncomePage.tsx", limitKb: 250, forbid: ["charts"] },
  {
    route: "/waterfall",
    page: "src/pages/FullWaterfallPage.tsx",
    limitKb: 168,
    forbid: ["charts"],
  },
  { route: "/forecast", page: "src/pages/ForecastPage.tsx", limitKb: 315 },
];

const dist = join(import.meta.dir, "..", "dist");
const manifest = JSON.parse(readFileSync(join(dist, ".vite", "manifest.json"), "utf8")) as Record<
  string,
  ManifestChunk
>;

const gzipKb = (file: string) => gzipSync(readFileSync(join(dist, file))).length / 1024;

/** The manifest keys a chunk statically pulls in, itself included. */
function staticClosure(key: string, seen = new Set<string>()): Set<string> {
  if (seen.has(key)) return seen;
  const chunk = manifest[key];
  if (!chunk) throw new Error(`Not in the build manifest: ${key}`);
  seen.add(key);
  for (const dep of chunk.imports ?? []) staticClosure(dep, seen);
  return seen;
}

const entryKey = Object.keys(manifest).find((k) => manifest[k]!.isEntry);
if (!entryKey) throw new Error("The build manifest has no entry chunk");
const entry = staticClosure(entryKey);

let failed = false;
const rows: string[] = [];
for (const b of BUDGETS) {
  const keys = staticClosure(b.page, new Set(entry));
  const kb = [...keys].reduce((sum, k) => sum + gzipKb(manifest[k]!.file), 0);
  const forbidden = (b.forbid ?? []).filter((name) =>
    [...keys].some((k) => manifest[k]!.name === name)
  );
  const ok = kb <= b.limitKb && forbidden.length === 0;
  if (!ok) failed = true;
  rows.push(
    `${ok ? "ok  " : "FAIL"} ${b.route.padEnd(11)} ${kb.toFixed(1).padStart(6)} KB / ${b.limitKb} KB` +
      (forbidden.length ? `  loads forbidden chunk: ${forbidden.join(", ")}` : "")
  );
}

console.log("First-load JS per route (gzip)\n" + rows.join("\n"));
if (failed) {
  console.error("\nA route is over budget. See docs/3. architecture/frontend-perf.md.");
  process.exit(1);
}
