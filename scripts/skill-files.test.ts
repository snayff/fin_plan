import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// PROC-012: an owned skill's SKILL.md stays under a size limit and its
// frontmatter says when to use it. After a compaction a skill is re-attached
// cut to a fixed length, so instructions past the cut are lost silently.
// Vendored skills (listed in skills-lock.json) come from upstream and are exempt.

const ROOT = join(import.meta.dir, "..");
export const SKILL_SIZE_LIMIT = 20_000; // characters

function trackedSkillFiles(): string[] {
  const out = Bun.spawnSync(["git", "ls-files", ".claude/skills"], { cwd: ROOT });
  return out.stdout.toString().split("\n").filter(Boolean);
}

function vendoredSkills(): Set<string> {
  const lock = JSON.parse(readFileSync(join(ROOT, ".claude/skills/skills-lock.json"), "utf8")) as {
    skills: Record<string, unknown>;
  };
  return new Set(Object.keys(lock.skills));
}

export function ownedSkills(files: string[], vendored: Set<string>): string[] {
  const names = new Set(
    files.map((f) => f.split("/")[2]).filter((n): n is string => !!n && !n.endsWith(".json"))
  );
  return [...names].filter((n) => !vendored.has(n)).sort();
}

export function frontmatter(text: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const fields: Record<string, string> = {};
  for (const line of (match?.[1] ?? "").split(/\r?\n/)) {
    const kv = /^([a-z-]+):\s*(.*)$/.exec(line);
    if (kv?.[1] && kv[2] !== undefined) fields[kv[1]] = kv[2];
  }
  return fields;
}

export function skillProblems(
  name: string,
  files: string[],
  read: (p: string) => string
): string[] {
  const path = `.claude/skills/${name}/SKILL.md`;
  if (!files.includes(path))
    return [`${name}: no tracked SKILL.md (exact case) in .claude/skills/${name}/`];
  const text = read(path);
  const problems: string[] = [];
  if (text.length >= SKILL_SIZE_LIMIT)
    problems.push(
      `${path}: ${text.length} characters, limit ${SKILL_SIZE_LIMIT}; move detail to a file beside it`
    );
  const fm = frontmatter(text);
  if (fm.name !== name)
    problems.push(`${path}: frontmatter name "${fm.name ?? ""}" should be "${name}"`);
  if (!/^Use\b/.test(fm.description ?? ""))
    problems.push(`${path}: description should start "Use" and say when to use the skill`);
  return problems;
}

describe("owned skill files (PROC-012)", () => {
  const files = trackedSkillFiles();
  const owned = ownedSkills(files, vendoredSkills());
  const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

  test("there are owned skills to check", () => {
    expect(owned.length).toBeGreaterThan(0);
  });

  test.each(owned)("%s meets PROC-012", (name) => {
    expect(skillProblems(name, files, read)).toEqual([]);
  });

  test("a lowercase, oversized, misnamed skill is caught", () => {
    const fake = (p: string) =>
      p.endsWith("big/SKILL.md")
        ? `---\nname: other\ndescription: Does things step by step\n---\n${"x".repeat(SKILL_SIZE_LIMIT)}`
        : "";
    expect(skillProblems("low", [".claude/skills/low/skill.md"], fake)).toHaveLength(1);
    expect(skillProblems("big", [".claude/skills/big/SKILL.md"], fake)).toHaveLength(3);
  });
});
