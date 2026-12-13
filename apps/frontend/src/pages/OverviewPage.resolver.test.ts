import { describe, expect, test } from "bun:test";
import type { WaterfallSummary } from "@finplan/shared";
import { resolveOverviewView, type ResolvedView } from "./OverviewPage.resolver";

function makeSummary(): WaterfallSummary {
  return {
    income: {
      total: 1000,
      byType: [
        {
          type: "salary",
          total: 1000,
          sources: [
            {
              id: "src-1",
              name: "Acme Salary",
              amount: 1000,
              lastReviewedAt: new Date("2026-01-01").toISOString(),
            },
          ],
        },
      ],
    },
    committed: {
      total: 200,
      bills: [
        {
          id: "bill-1",
          name: "Rent",
          amount: 200,
          lastReviewedAt: new Date("2026-01-15").toISOString(),
        },
      ],
      nonMonthlyBills: [{ id: "yearly-1", name: "Car tax" }],
    },
    discretionary: {
      total: 0,
      categories: [{ id: "disc-1", name: "Groceries" }],
      savings: { allocations: [{ id: "save-1", name: "Rainy day" }] },
    },
    surplus: 800,
  } as unknown as WaterfallSummary;
}

describe("resolveOverviewView", () => {
  test.each([
    ["null param", null],
    ["type:<unknown>", "type:bogus"],
    ["item:<unknown id>", "item:does-not-exist"],
    ["malformed param", "garbage"],
  ])("%s resolves to none", (_label, param) => {
    expect(resolveOverviewView(param, makeSummary())).toEqual({ type: "none" });
  });

  test("item:<id> without summary resolves to none", () => {
    expect(resolveOverviewView("item:src-1", undefined)).toEqual({ type: "none" });
  });

  test("committed-bills param resolves to committed_bills view", () => {
    expect(resolveOverviewView("committed-bills", makeSummary())).toEqual({
      type: "committed_bills",
    });
  });

  test("type:<valid> resolves to income_type view with label", () => {
    expect(resolveOverviewView("type:salary", makeSummary())).toEqual({
      type: "income_type",
      incomeType: "salary",
      label: "Salary",
    });
  });

  test.each([
    ["src-1", "income", "Acme Salary"],
    ["bill-1", "committed", "Rent"],
  ])("item:%s resolves against the %s tier", (id, tier, name) => {
    expect(resolveOverviewView(`item:${id}`, makeSummary())).toMatchObject({
      type: "item",
      item: { id, tier, name },
    });
  });

  test.each([
    ["yearly-1", "committed", "Car tax"],
    ["disc-1", "discretionary", "Groceries"],
    ["save-1", "discretionary", "Rainy day"],
  ])("item:%s resolves to the %s tier", (id, tier, name) => {
    const expected = { type: "item", item: { id, tier, name } } as ResolvedView;
    expect(resolveOverviewView(`item:${id}`, makeSummary())).toEqual(expected);
  });
});
