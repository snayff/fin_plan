import { describe, it, expect } from "bun:test";
import { CONCEPT_ENTRIES, getConceptEntry } from "./concepts";

describe("CONCEPT_ENTRIES", () => {
  it("contains exactly 6 concepts, each with the required fields and no self-references", () => {
    expect(CONCEPT_ENTRIES.length).toBe(6);
    for (const entry of CONCEPT_ENTRIES) {
      expect(typeof entry.id).toBe("string");
      expect(typeof entry.title).toBe("string");
      expect(typeof entry.summary).toBe("string");
      expect(typeof entry.whyItMatters).toBe("string");
      expect(typeof entry.visualType).toBe("string");
      expect(Array.isArray(entry.relatedTermIds)).toBe(true);
      expect(entry.relatedTermIds).not.toContain(entry.id);
    }
  });

  it("has a seeThisInFinplan route only where a target page exists", () => {
    expect(getConceptEntry("waterfall")?.seeThisInFinplan).toBe("/overview");
    expect(getConceptEntry("net-worth")?.seeThisInFinplan).toBeUndefined();
  });
});

describe("getConceptEntry", () => {
  it("returns an entry by id, undefined for an unknown id", () => {
    expect(getConceptEntry("amortisation")?.title).toBe("Amortisation (÷12, ÷3, × 52/12)");
    expect(getConceptEntry("unknown-id")).toBeUndefined();
  });
});
