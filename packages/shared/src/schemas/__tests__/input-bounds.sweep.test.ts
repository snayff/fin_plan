import { describe, it, expect } from "bun:test";
import { z } from "zod";
import * as schemaExports from "../index";

/**
 * Systematic bounds sweep.
 *
 * Walks every exported input schema (create/update/upsert/query/…) and
 * asserts that every numeric leaf rejects non-finite and astronomically
 * large values, and every string leaf rejects megabyte payloads. This
 * complements the hand-written cases in input-bounds.test.ts by covering
 * fields added in the future automatically.
 */

const INPUT_NAME =
  /^(create|update|upsert|set|record|rename|accept|confirm|delete|batch|bulk|reset|import|staleness|confirmed|updated)/i;
const QUERY_NAME = /query/i;
/** Output-only shapes — not parsed from user input. */
const EXCLUDE = /(response|result|row|point|summary|projection)/i;
/** Input schemas whose names don't match the patterns above. */
const EXTRA_INPUT_SCHEMAS = new Set(["householdExportSchema"]);

const HOSTILE_NUMBERS: ReadonlyArray<readonly [string, number]> = [
  ["Infinity", Infinity],
  ["-Infinity", -Infinity],
  ["NaN", NaN],
  ["1e308", 1e308],
  ["-1e308", -1e308],
];
const MEGABYTE_STRING = "x".repeat(1_000_000);

// Minimal structural view of zod v4 internals (`schema._zod.def`) used for traversal.
interface AnyDef {
  type: string;
  innerType?: z.ZodType;
  shape?: Record<string, z.ZodType>;
  element?: z.ZodType;
  keyType?: z.ZodType;
  valueType?: z.ZodType;
  items?: z.ZodType[];
  options?: z.ZodType[];
  left?: z.ZodType;
  right?: z.ZodType;
  getter?: () => z.ZodType;
  in?: z.ZodType;
  out?: z.ZodType;
}

const defOf = (t: z.ZodType): AnyDef => t._zod.def as unknown as AnyDef;

function unwrap(t: z.ZodType): z.ZodType {
  for (;;) {
    const def = defOf(t);
    switch (def.type) {
      case "optional":
      case "nullable":
      case "default":
      case "prefault":
      case "catch":
      case "readonly":
      case "nonoptional":
        t = def.innerType!;
        break;
      case "pipe":
        // `.transform()` is a pipe into a transform; z.preprocess is a pipe out
        // of one. Either way the validating schema is the other side.
        if (defOf(def.out!).type === "transform") t = def.in!;
        else if (defOf(def.in!).type === "transform") t = def.out!;
        else return t;
        break;
      default:
        return t;
    }
  }
}

interface SweepState {
  leavesProbed: number;
  violations: string[];
}

function probeLeaf(t: z.ZodType, kind: string, name: string, path: string, state: SweepState) {
  state.leavesProbed++;
  if (kind === "number") {
    for (const [label, value] of HOSTILE_NUMBERS) {
      if (t.safeParse(value).success) {
        state.violations.push(`${name} :: ${path} accepts ${label}`);
      }
    }
  } else if (kind === "string") {
    if (t.safeParse(MEGABYTE_STRING).success) {
      state.violations.push(`${name} :: ${path} accepts a 1MB string`);
    }
  }
}

function walk(t: z.ZodType, name: string, path: string, depth: number, state: SweepState) {
  if (depth > 12) return;
  t = unwrap(t);
  const def = defOf(t);
  switch (def.type) {
    case "object": {
      const shape = def.shape!;
      for (const key of Object.keys(shape)) {
        walk(shape[key]!, name, path ? `${path}.${key}` : key, depth + 1, state);
      }
      return;
    }
    case "array":
      walk(def.element!, name, `${path}[*]`, depth + 1, state);
      return;
    case "record":
      walk(def.valueType!, name, `${path}{value}`, depth + 1, state);
      return;
    case "map":
      walk(def.keyType!, name, `${path}{key}`, depth + 1, state);
      walk(def.valueType!, name, `${path}{value}`, depth + 1, state);
      return;
    case "tuple":
      def.items!.forEach((item, i) => walk(item, name, `${path}[${i}]`, depth + 1, state));
      return;
    case "union":
      def.options!.forEach((option, i) => walk(option, name, `${path}|${i}`, depth + 1, state));
      return;
    case "intersection":
      walk(def.left!, name, `${path}&left`, depth + 1, state);
      walk(def.right!, name, `${path}&right`, depth + 1, state);
      return;
    case "lazy":
      walk(def.getter!(), name, path, depth + 1, state);
      return;
    case "pipe":
      // Probe the whole pipeline (covers z.coerce.number().pipe(...)).
      probeLeaf(t, defOf(unwrap(def.in!)).type, name, path, state);
      return;
    case "number":
    case "string":
      probeLeaf(t, def.type, name, path, state);
      return;
    default:
      return; // enums, dates, booleans, literals, etc.
  }
}

function collectInputSchemas(): Array<[string, z.ZodType]> {
  const result: Array<[string, z.ZodType]> = [];
  for (const [name, value] of Object.entries(schemaExports)) {
    if (!(value instanceof z.ZodType)) continue;
    if (EXTRA_INPUT_SCHEMAS.has(name)) {
      result.push([name, value as z.ZodType]);
      continue;
    }
    if (EXCLUDE.test(name)) continue;
    if (!INPUT_NAME.test(name) && !QUERY_NAME.test(name)) continue;
    result.push([name, value as z.ZodType]);
  }
  return result;
}

describe("input schema bounds sweep", () => {
  const inputSchemas = collectInputSchemas();

  it("finds a meaningful number of input schemas (guards against filter drift)", () => {
    expect(inputSchemas.length).toBeGreaterThanOrEqual(50);
  });

  it("every numeric and string field in every input schema is bounded", () => {
    const state: SweepState = { leavesProbed: 0, violations: [] };
    for (const [name, schema] of inputSchemas) {
      walk(schema, name, "", 0, state);
    }
    // Guard against the walker silently probing nothing.
    expect(state.leavesProbed).toBeGreaterThanOrEqual(250);
    expect(state.violations).toEqual([]);
  });
});
