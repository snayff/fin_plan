import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GLOSSARY_ENTRIES, getGlossaryEntry, type GlossaryTag } from "./glossary";

// definitions.md is the canonical source for every tooltip term. The glossary
// must mirror it exactly (one entry per term), so parity is asserted against the
// live doc rather than a hardcoded count — that way drift fails the build.
const DEFINITIONS_PATH = join(import.meta.dir, "../../../../docs/2. design/definitions.md");

function definitionTerms(): string[] {
  const md = readFileSync(DEFINITIONS_PATH, "utf-8");
  return md
    .split("\n")
    .filter((line) => line.startsWith("## "))
    .map((line) => line.slice(3).trim());
}

/** Map each `## Term` heading to the text of its `**Tooltip**:` line. */
function definitionTooltips(): Map<string, string> {
  const md = readFileSync(DEFINITIONS_PATH, "utf-8");
  const tooltips = new Map<string, string>();
  let term: string | null = null;
  for (const line of md.split(/\r?\n/)) {
    if (line.startsWith("## ")) term = line.slice(3).trim();
    else if (term && line.startsWith("**Tooltip**:")) {
      tooltips.set(term, line.slice("**Tooltip**:".length).trim());
      term = null;
    }
  }
  return tooltips;
}

describe("GLOSSARY_ENTRIES", () => {
  it("mirrors definitions.md one-to-one (no missing terms, no orphans)", () => {
    const terms = definitionTerms();
    const glossaryTerms = GLOSSARY_ENTRIES.map((e) => e.term);
    expect(GLOSSARY_ENTRIES.length).toBe(terms.length);
    expect(terms.filter((t) => !glossaryTerms.includes(t))).toEqual([]);
    expect(glossaryTerms.filter((t) => !terms.includes(t))).toEqual([]);
  });

  it("renders each term's tooltip text exactly as definitions.md states it", () => {
    const tooltips = definitionTooltips();
    const drifted = GLOSSARY_ENTRIES.filter(
      (e) => tooltips.has(e.term) && tooltips.get(e.term) !== e.definition
    ).map((e) => ({ term: e.term, doc: tooltips.get(e.term), glossary: e.definition }));
    expect(drifted).toEqual([]);
  });

  it("has unique ids, sorted alphabetically by term", () => {
    const ids = GLOSSARY_ENTRIES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const terms = GLOSSARY_ENTRIES.map((e) => e.term);
    expect(terms).toEqual([...terms].sort((a, b) => a.localeCompare(b)));
  });

  it("each entry has the required fields, a valid tag and no self-references", () => {
    const validTags: GlossaryTag[] = ["financial", "finplan"];
    for (const entry of GLOSSARY_ENTRIES) {
      expect(typeof entry.id).toBe("string");
      expect(typeof entry.term).toBe("string");
      expect(typeof entry.definition).toBe("string");
      expect(Array.isArray(entry.relatedConceptIds)).toBe(true);
      expect(Array.isArray(entry.appearsIn)).toBe(true);
      expect(validTags).toContain(entry.tag);
      expect(entry.relatedConceptIds).not.toContain(entry.id);
      expect(entry.relatedTermIds).not.toContain(entry.id);
    }
  });
});

describe("getGlossaryEntry", () => {
  it("returns an entry by id, undefined for an unknown id", () => {
    expect(getGlossaryEntry("waterfall")?.term).toBe("Waterfall");
    expect(getGlossaryEntry("unknown-id")).toBeUndefined();
  });
});
