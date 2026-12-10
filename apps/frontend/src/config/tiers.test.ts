import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { WaterfallTierEnum } from "@finplan/shared";
import { ITEM_TIERS, TIER_ORDER, TIERS } from "./tiers";

const indexCss = readFileSync(join(import.meta.dir, "..", "index.css"), "utf8");

describe("tiers", () => {
  it("lists the item tiers in the API's order", () => {
    expect([...ITEM_TIERS]).toEqual([...WaterfallTierEnum.options]);
  });

  it("orders the cascade income → committed → discretionary → surplus", () => {
    expect([...TIER_ORDER]).toEqual(["income", "committed", "discretionary", "surplus"]);
  });

  it("configures every tier under its own key", () => {
    for (const tier of TIER_ORDER) {
      expect(TIERS[tier].tier).toBe(tier);
      expect(TIERS[tier].route).toBe(`/${tier}`);
    }
  });

  it("reads each tier's colour from its design token", () => {
    for (const tier of TIER_ORDER) {
      const { token, color, textClass } = TIERS[tier];
      expect(token).toBe(`tier-${tier}`);
      expect(color).toBe(`hsl(var(--${token}))`);
      expect(textClass).toBe(`text-${token}`);
      expect(indexCss).toMatch(new RegExp(`--${token}:`));
    }
  });
});
