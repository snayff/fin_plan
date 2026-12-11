import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// One Bun version for the whole repo: "packageManager" in the root
// package.json. CI reads it directly (setup-bun's bun-version-file); the
// Dockerfiles can't, so this test fails when one of them drifts.

const ROOT = join(import.meta.dir, "..");
const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");

const packageManager = (JSON.parse(read("package.json")) as { packageManager?: string })
  .packageManager;
const version = packageManager?.match(/^bun@(\d+\.\d+\.\d+)$/)?.[1];

const DOCKERFILES = [
  "apps/backend/Dockerfile",
  "apps/backend/Dockerfile.dev",
  "apps/frontend/Dockerfile",
  "apps/frontend/Dockerfile.dev",
];

const WORKFLOWS = readdirSync(join(ROOT, ".github/workflows"))
  .filter((name) => name.endsWith(".yml"))
  .map((name) => `.github/workflows/${name}`)
  .concat(".github/actions/setup/action.yml");

describe("Bun version", () => {
  test("package.json pins an exact Bun version in packageManager", () => {
    expect(version).toBeDefined();
  });

  test.each(DOCKERFILES)("%s uses the packageManager Bun image", (file) => {
    const images = [...read(file).matchAll(/oven\/bun:([^\s"]+)/g)].map((m) => m[1]);
    expect(images.length).toBeGreaterThan(0);
    for (const tag of images) expect(tag).toBe(`${version}-alpine`);
  });

  test.each(WORKFLOWS)("%s takes the Bun version from package.json", (file) => {
    // A literal bun-version would bypass packageManager.
    expect(read(file)).not.toMatch(/^\s*bun-version:/m);
  });
});
