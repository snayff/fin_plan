import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chartColours, chartTooltipStyle, tierShades, tokenColour } from "./chartColours";

const indexCss = readFileSync(join(import.meta.dir, "..", "index.css"), "utf8");
const definedTokens = new Set([...indexCss.matchAll(/^\s*--([\w-]+):/gm)].map((m) => m[1]));

/** Every `var(--token)` a colour string reads. */
function tokensIn(colour: string): string[] {
  return [...colour.matchAll(/var\(--([\w-]+)\)/g)].map((m) => m[1]!);
}

describe("tokenColour", () => {
  it("references the token, opaque by default", () => {
    expect(tokenColour("chart-6")).toBe("hsl(var(--chart-6))");
  });

  it("applies an absolute alpha", () => {
    expect(tokenColour("foreground", 0.4)).toBe("hsl(var(--foreground) / 0.4)");
  });

  it("gives foreground its design default alpha", () => {
    expect(tokenColour("foreground")).toBe("hsl(var(--foreground) / var(--foreground-alpha))");
  });
});

describe("chartColours", () => {
  const values = [
    ...Object.values(chartColours),
    String(chartTooltipStyle.background),
    String(chartTooltipStyle.border),
  ];

  it("contains no colour literals", () => {
    for (const value of values) {
      expect(value).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    }
  });

  it("reads only tokens that index.css defines", () => {
    for (const value of values) {
      for (const token of tokensIn(value)) {
        expect(definedTokens.has(token)).toBe(true);
      }
    }
  });
});

describe("tierShades", () => {
  it("returns no shades for zero or negative counts", () => {
    expect(tierShades("committed", 0)).toEqual([]);
    expect(tierShades("committed", -1)).toEqual([]);
  });

  it("uses the tier colour itself for a single segment", () => {
    expect(tierShades("committed", 1)).toEqual(["hsl(var(--tier-committed))"]);
  });

  it("caps at seven shades, all distinct", () => {
    const shades = tierShades("discretionary", 10);
    expect(shades).toHaveLength(7);
    expect(new Set(shades).size).toBe(7);
  });

  it("derives every shade from the tier token, brightest first", () => {
    const shades = tierShades("committed", 3);
    expect(shades).toHaveLength(3);
    for (const shade of shades) {
      expect(shade).toContain("var(--tier-committed)");
    }
    expect(shades[0]).toContain("var(--foreground)");
    expect(shades[2]).toContain("var(--background)");
  });
});
