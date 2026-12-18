import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DIGEST_BUDGET, SEARCH_HABITS, digest } from "./subagent-digest";

const ROOT = join(import.meta.dir, "..");
const rulebook = readFileSync(join(ROOT, "docs/3. architecture/rulebook.md"), "utf8");

describe("subagent digest", () => {
  test("lists every rule in the rulebook index, within budget", () => {
    const ids = [...rulebook.matchAll(/\[([A-Z]+-\d{3})\]\(rules\//g)].map((m) => m[1] ?? "");
    const text = digest(rulebook, "general-purpose");
    expect(ids.length).toBeGreaterThan(50);
    expect(ids.filter((id) => !text.includes(id))).toEqual([]);
    expect(text.length).toBeLessThanOrEqual(DIGEST_BUDGET);
  });

  test("adds the search habits for Explore agents only", () => {
    expect(digest(rulebook, "Explore")).toContain(SEARCH_HABITS);
    expect(digest(rulebook, "general-purpose")).not.toContain(SEARCH_HABITS);
  });

  test("is empty when the index cannot be read, so the hook prints nothing", () => {
    expect(digest("no table here", "Explore")).toBe("");
  });

  test("the hook prints valid hook JSON, and nothing on bad input", () => {
    const run = (stdin: string) =>
      Bun.spawnSync(["bun", join(ROOT, "scripts/subagent-digest.ts")], {
        stdin: new TextEncoder().encode(stdin),
      });
    const ok = run('{"agent_type":"Explore"}');
    const parsed = JSON.parse(ok.stdout.toString()) as {
      hookSpecificOutput: { hookEventName: string; additionalContext: string };
    };
    expect(parsed.hookSpecificOutput.hookEventName).toBe("SubagentStart");
    expect(parsed.hookSpecificOutput.additionalContext).toContain("PROC-001");
    const bad = run("not json");
    expect(bad.exitCode).toBe(0);
    expect(bad.stdout.toString()).toBe("");
  });
});
