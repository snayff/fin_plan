import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Every dependency is pinned to an exact version. No bot raises versions:
// an upgrade is a deliberate change made by hand, with a lockfile and CI run
// to prove it (docs/3. architecture/dependency-management.md). A range would
// let `bun install` move a version without anyone deciding to.

const ROOT = join(import.meta.dir, "..");

const MANIFESTS = [
  "package.json",
  "apps/backend/package.json",
  "apps/frontend/package.json",
  "packages/shared/package.json",
];

const FIELDS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
  "overrides",
] as const;

// An exact semver version, with an optional prerelease/build tag.
const EXACT = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

// This repo's own workspace packages, which resolve to the local copy.
const WORKSPACE = /^@finplan\//;

type Manifest = Partial<Record<(typeof FIELDS)[number], Record<string, string>>>;

describe("pinned dependencies", () => {
  test.each(MANIFESTS)("%s pins every dependency to an exact version", (file) => {
    const manifest = JSON.parse(readFileSync(join(ROOT, file), "utf8")) as Manifest;
    const ranged = FIELDS.flatMap((field) =>
      Object.entries(manifest[field] ?? {})
        .filter(([name, version]) => !WORKSPACE.test(name) && !EXACT.test(version))
        .map(([name, version]) => `${field}.${name}: ${version}`)
    );
    expect(ranged).toEqual([]);
  });

  test("the pattern rejects ranges", () => {
    for (const range of ["^1.2.3", "~1.2.3", ">=1.2.3", "1.x", "*", "latest"]) {
      expect(EXACT.test(range)).toBe(false);
    }
  });

  test.each(["bunfig.toml", "apps/backend/bunfig.toml", "apps/frontend/bunfig.toml"])(
    "%s makes bun add save exact versions",
    (file) => {
      expect(readFileSync(join(ROOT, file), "utf8")).toMatch(/^\[install\]\s*\nexact = true$/m);
    }
  );
});
