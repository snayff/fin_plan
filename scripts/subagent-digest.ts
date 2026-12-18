// SubagentStart hook: gives every subagent a short digest of the rulebook
// index, generated from docs/3. architecture/rulebook.md at run time so it is
// never a hand copy. Explore agents also get the search habits. Registered in
// .claude/settings.json. It fails silently: on any error it prints nothing and
// exits 0, and the subagent starts without the digest.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
/** additionalContext is cut at 10,000 characters; stay well inside it. */
export const DIGEST_BUDGET = 6_000;

export const SEARCH_HABITS =
  "Search habits: find where a symbol is defined before its references; get file locations (Grep, files only) before reading; read excerpts, not whole files; skip tests unless asked. `bun scripts/exports-map.ts` lists each package's exports.";

export function digest(rulebook: string, agentType: string): string {
  const rules = [
    ...rulebook.matchAll(/^\|\s*\[([A-Z]+-\d{3})\]\(rules\/[A-Z]+\.md\)\s*\|\s*(.*?)\s*\|/gm),
  ].map((m) => `${m[1]} ${m[2]}`);
  if (rules.length === 0) return "";
  let text = [
    "finplan rules (index of docs/3. architecture/rulebook.md; read the rule file before relying on one):",
    ...rules,
  ].join("\n");
  if (agentType === "Explore") text += `\n\n${SEARCH_HABITS}`;
  return text.length <= DIGEST_BUDGET ? text : text.slice(0, DIGEST_BUDGET);
}

if (import.meta.main) {
  try {
    const input = JSON.parse((await Bun.stdin.text()) || "{}") as { agent_type?: string };
    const text = digest(
      readFileSync(join(ROOT, "docs/3. architecture/rulebook.md"), "utf8"),
      input.agent_type ?? ""
    );
    if (text) {
      console.log(
        JSON.stringify({
          hookSpecificOutput: { hookEventName: "SubagentStart", additionalContext: text },
        })
      );
    }
  } catch {
    // Silent by design: a missing digest must never stop a subagent.
  }
}
