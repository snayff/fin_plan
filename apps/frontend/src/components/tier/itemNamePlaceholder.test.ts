import { describe, it, expect } from "bun:test";
import { getItemNamePlaceholder } from "./itemNamePlaceholder";

type Tier = "income" | "committed" | "discretionary";

describe("getItemNamePlaceholder", () => {
  it.each([
    // Subcategory-specific copy (case- and whitespace-insensitive)
    ["Salary", "income", "e.g. Salary, Bonus"],
    ["  salary  ", "income", "e.g. Salary, Bonus"],
    ["Housing", "committed", "e.g. Mortgage, Council Tax"],
    ["Food", "discretionary", "e.g. Weekly Shop, Work Lunches"],
    ["Savings", "discretionary", "e.g. Emergency Fund, ISA Top-up"],
    // Unknown subcategories fall back to the tier-other entry
    ["Unknown", "income", "e.g. Freelance, Rental Income"],
    ["Unknown", "committed", "e.g. Insurance, Childcare"],
    ["Unknown", "discretionary", "e.g. Hobbies, Gadgets"],
  ] as [string, Tier, string][])("%p (%s) → %s", (name, tier, expected) => {
    expect(getItemNamePlaceholder(name, tier)).toBe(expected);
  });

  it("does not partially match a key", () => {
    expect(getItemNamePlaceholder("NETFLIX-ish", "committed")).toBe(
      getItemNamePlaceholder("committed-other", "committed")
    );
  });

  it.each([
    ["Salary", "income"],
    ["Dividends", "income"],
    ["Other", "income"],
    ["Housing", "committed"],
    ["Utilities", "committed"],
    ["Services", "committed"],
    ["Other", "committed"],
    ["Food", "discretionary"],
    ["Fun", "discretionary"],
    ["Clothes", "discretionary"],
    ["Savings", "discretionary"],
    ["Other", "discretionary"],
  ] as [string, Tier][])("%s (%s) follows the 'e.g. X, Y' tone rule", (name, tier) => {
    const result = getItemNamePlaceholder(name, tier);
    expect(result.startsWith("e.g. ")).toBe(true);
    expect(result.split(", ").length).toBe(2);
  });
});
