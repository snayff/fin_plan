// Reports what every Claude Code session in this repo loads before any work:
// the project instructions, each skill's and agent's frontmatter description
// (the listing the model sees), and the SubagentStart digest. Sizes are in
// characters, with a rough token estimate (chars / 4). Run on demand:
//   bun scripts/context-size.ts
// Nothing is written; decisions about cuts go in the PR that makes them.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");

function description(file: string): string {
  const text = readFileSync(file, "utf8");
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
  return /^description:\s*(.*)$/m.exec(fm)?.[1] ?? "";
}

const rows: [string, number][] = [];
const add = (label: string, text: string) => rows.push([label, text.length]);

add(".claude/CLAUDE.md", readFileSync(join(ROOT, ".claude/CLAUDE.md"), "utf8"));
const memory = join(ROOT, "CLAUDE.md");
if (existsSync(memory)) add("CLAUDE.md", readFileSync(memory, "utf8"));

for (const name of readdirSync(join(ROOT, ".claude/skills"), { withFileTypes: true })) {
  const file = join(ROOT, ".claude/skills", name.name, "SKILL.md");
  if (name.isDirectory() && existsSync(file))
    add(`skill ${name.name} (description)`, description(file));
}
for (const name of readdirSync(join(ROOT, ".claude/agents"))) {
  if (name.endsWith(".md"))
    add(`agent ${name} (description)`, description(join(ROOT, ".claude/agents", name)));
}
const digest = join(ROOT, "scripts/subagent-digest.ts");
if (existsSync(digest)) {
  const out = Bun.spawnSync(["bun", digest], { cwd: ROOT, stdin: new TextEncoder().encode("{}") });
  add("SubagentStart digest", out.stdout.toString());
}

rows.sort((a, b) => b[1] - a[1]);
const width = Math.max(...rows.map(([l]) => l.length));
let total = 0;
for (const [label, chars] of rows) {
  total += chars;
  console.log(
    `${label.padEnd(width)}  ${String(chars).padStart(6)} chars  ~${Math.round(chars / 4)} tokens`
  );
}
console.log(
  `${"total".padEnd(width)}  ${String(total).padStart(6)} chars  ~${Math.round(total / 4)} tokens`
);
