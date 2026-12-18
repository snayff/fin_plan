// Prints a compact map of each package's exports: one line per source file
// with the names it exports. Use it to find where a symbol is defined before
// searching for its references. Output is printed, never committed.
//   bun scripts/exports-map.ts [package-dir ...]   (default: every package)
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dir, "..");
const PACKAGES = ["packages/shared/src", "apps/backend/src", "apps/frontend/src"];
const EXPORT =
  /^export\s+(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:const|let|function\*?|class|type|interface|enum|abstract\s+class)\s+([A-Za-z0-9_$]+)/gm;
const RE_EXPORT = /^export\s+(?:type\s+)?\{([^}]*)\}/gm;

export function exportNames(source: string): string[] {
  const names = [...source.matchAll(EXPORT)].map((m) => m[1] ?? "");
  for (const m of source.matchAll(RE_EXPORT)) {
    for (const part of (m[1] ?? "").split(",")) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .pop()
        ?.replace(/^type\s+/, "");
      if (name) names.push(name);
    }
  }
  return [...new Set(names.filter(Boolean))];
}

if (import.meta.main) {
  const dirs = process.argv.slice(2).length ? process.argv.slice(2) : PACKAGES;
  for (const dir of dirs) {
    const files = new Bun.Glob("**/*.{ts,tsx}").scanSync({ cwd: join(ROOT, dir) });
    const lines: string[] = [];
    for (const file of [...files].sort()) {
      if (/\.test\.tsx?$|\.d\.ts$|(^|\/)(test|__tests__)\//.test(file.replace(/\\/g, "/")))
        continue;
      const names = exportNames(readFileSync(join(ROOT, dir, file), "utf8"));
      if (names.length)
        lines.push(
          `${relative(ROOT, join(ROOT, dir, file)).replace(/\\/g, "/")}: ${names.join(", ")}`
        );
    }
    console.log(`## ${dir} (${lines.length} files)\n${lines.join("\n")}\n`);
  }
}
