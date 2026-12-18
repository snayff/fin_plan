import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";

// PROC-007 principle 5: a claim about the code is checked. Every repo path cited
// in backticks in the rule files, the rulebook, the placement test and the owned
// skills and agents must exist. Out of scope: ADRs (they quote paths as they
// were), placeholders (`<name>`), globs and commands. A line containing
// "path-check: ignore" is skipped.

const ROOT = join(import.meta.dir, "..");
const ARCH = "docs/3. architecture";

function sources(): string[] {
  const vendored = new Set(
    Object.keys(
      (
        JSON.parse(readFileSync(join(ROOT, ".claude/skills/skills-lock.json"), "utf8")) as {
          skills: Record<string, unknown>;
        }
      ).skills
    )
  );
  const tracked = Bun.spawnSync(["git", "ls-files", ".claude/skills", ".claude/agents"], {
    cwd: ROOT,
  })
    .stdout.toString()
    .split("\n")
    .filter((f) => /\/(SKILL|[\w-]+)\.md$/.test(f))
    .filter(
      (f) =>
        f.startsWith(".claude/agents/") ||
        (/\/SKILL\.md$/.test(f) && !vendored.has(f.split("/")[2] ?? ""))
    );
  const rules = readdirSync(join(ROOT, ARCH, "rules")).map((f) => `${ARCH}/rules/${f}`);
  return [`${ARCH}/rulebook.md`, `${ARCH}/where-things-go.md`, ...rules, ...tracked];
}

// A backticked span is a path if it has a slash, no placeholder, glob or shell
// syntax, and ends in a file extension or a slash. Spaces are allowed only in
// the numbered docs folders ("docs/3. architecture/...").
export function citedPath(span: string): string | null {
  const s = span.trim();
  if (!s.includes("/") || /[<>*{}[\]$~|&;=@`'"(),^:]/.test(s) || s.startsWith("-")) return null;
  if (/\s/.test(s) && !s.startsWith("docs/")) return null;
  if (!/\.[a-z0-9]+$/i.test(s) && !s.endsWith("/")) return null;
  if (!s.replace(/\/$/, "").includes("/")) return null; // a bare folder name such as `src/` is generic
  return s;
}

export function missingPaths(file: string, text: string, exists: (p: string) => boolean): string[] {
  const missing: string[] = [];
  let fenced = false;
  text.split(/\r?\n/).forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced || line.includes("path-check: ignore")) return; // fenced blocks hold examples and commands
    for (const m of line.matchAll(/`([^`]+)`/g)) {
      const p = citedPath(m[1] ?? "");
      if (!p) continue;
      const candidates = [p, join(dirname(file), p), join(ARCH, p)];
      if (!candidates.some(exists)) missing.push(`${file}:${i + 1} \`${p}\``);
    }
  });
  return missing;
}

describe("cited paths exist (PROC-007)", () => {
  // A path git ignores is local by design (a private denylist, a scratch folder).
  const ignored = (p: string) =>
    Bun.spawnSync(["git", "check-ignore", "-q", p], { cwd: ROOT }).exitCode === 0;
  const exists = (p: string) => existsSync(join(ROOT, p)) || ignored(p);

  test.each(sources())("%s cites only paths that exist", (file) => {
    expect(missingPaths(file, readFileSync(join(ROOT, file), "utf8"), exists)).toEqual([]);
  });

  test("a missing path is reported with its line; placeholders and commands are not paths", () => {
    const text =
      "see `scripts/nope.ts`\nrun `bun run lint`\nin `docs/4. planning/<slug>/`\n`origin/stage` `src/`\n```\n`a/b.ts`\n```";
    expect(missingPaths("x.md", text, () => false)).toEqual(["x.md:1 `scripts/nope.ts`"]);
  });
});
