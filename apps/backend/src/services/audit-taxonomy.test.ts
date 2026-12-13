import { describe, it, expect } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { AuditAction, ResourceSlugEnum } from "@finplan/shared";

const ROOT = join(import.meta.dir, "..");

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith(".") || entry === "node_modules") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (/\.(ts|tsx)$/.test(entry) && !/\.test\./.test(entry)) yield full;
  }
}

const sources = [...walk(ROOT)].map((file) => ({ file, src: readFileSync(file, "utf8") }));

describe("audit taxonomy", () => {
  it.each([
    [
      "`action:` literal is a known AuditAction",
      /action:\s*["'`]([A-Z_]+)["'`]/g,
      Object.values(AuditAction) as string[],
    ],
    [
      "`resource:` literal is in ResourceSlugEnum",
      /resource:\s*["'`]([a-z-]+)["'`]/g,
      ResourceSlugEnum.options as string[],
    ],
  ])("every backend %s", (_label, pattern, values) => {
    const known = new Set(values);
    const bad = sources.flatMap(({ file, src }) =>
      [...src.matchAll(pattern)]
        .filter((m) => !known.has(m[1]!))
        .map((m) => ({ file, value: m[1] }))
    );
    expect(bad).toEqual([]);
  });
});
