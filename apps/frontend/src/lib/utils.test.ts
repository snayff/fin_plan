import { describe, expect, it } from "bun:test";
import tailwindConfig from "../../tailwind.config.js";
import { cn } from "./utils";

const extend = tailwindConfig.theme?.extend as {
  fontSize: Record<string, unknown>;
  spacing: Record<string, unknown>;
};

describe("cn", () => {
  it.each(Object.keys(extend.fontSize))(
    "keeps the text-%s size when merged with a text colour",
    (size) => {
      expect(cn(`text-${size}`, "text-tier-income")).toBe(`text-${size} text-tier-income`);
    }
  );

  it.each(Object.keys(extend.fontSize))("lets a later size override text-%s", (size) => {
    expect(cn(`text-${size}`, "text-sm")).toBe("text-sm");
  });

  it.each(Object.keys(extend.spacing))("treats %s as a spacing token", (token) => {
    expect(cn(`w-${token}`, "w-4")).toBe("w-4");
    expect(cn(`pl-${token}`, "text-foreground")).toBe(`pl-${token} text-foreground`);
  });
});
