/**
 * The design doc describes the token file. Its appendix lists every colour
 * token with the colour it renders; this test recomputes each from
 * src/index.css, so a token change that skips the doc fails here.
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const indexCss = readFileSync(join(import.meta.dir, "index.css"), "utf8");
const designDoc = readFileSync(
  join(import.meta.dir, "..", "..", "..", "docs", "2. design", "design-system.md"),
  "utf8"
);

const rootBlock = indexCss.slice(
  indexCss.indexOf(":root"),
  indexCss.indexOf("}", indexCss.indexOf(":root"))
);
const tokens = new Map(
  [...rootBlock.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()])
);

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255)) as [number, number, number];
}

/** The colour a token renders, written as the doc writes it. */
function rendered(token: string): string | null {
  const channels = /^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%$/.exec(tokens.get(token) ?? "");
  if (!channels) return null;
  const [r, g, b] = hslToRgb(
    Number(channels[1]),
    Number(channels[2]) / 100,
    Number(channels[3]) / 100
  );
  const alpha = tokens.get(`${token}-alpha`);
  if (alpha) return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const appendix = designDoc.slice(designDoc.indexOf("## Appendix: Full Token Reference"));
const rows = [...appendix.matchAll(/^\| `([\w-]+)`\s*\| `([^`]+)`/gm)].map((m) => ({
  token: m[1]!,
  value: m[2]!,
}));

describe("design-system.md token appendix", () => {
  it("lists tokens", () => {
    expect(rows.length).toBeGreaterThan(30);
  });

  it.each(rows)("$token matches index.css", ({ token, value }) => {
    expect(tokens.has(token)).toBe(true);
    expect(value).toBe(rendered(token)!);
  });

  it("lists every colour token in index.css", () => {
    const listed = new Set(rows.map((r) => r.token));
    const colourTokens = [...tokens.keys()].filter(
      (t) => rendered(t) !== null && !t.endsWith("-foreground") && t !== "foreground"
    );
    const missing = colourTokens.filter((t) => !listed.has(t));
    expect(missing).toEqual([]);
  });
});
