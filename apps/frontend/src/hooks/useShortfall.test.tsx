import { describe, it, expect } from "bun:test";
import { waitFor } from "@testing-library/react";
import type { CashflowShortfall } from "@finplan/shared";
import { server } from "@/test/msw/server";
import { mockRoute } from "@/test/msw/contract";
import { renderHookWithProviders } from "@/test/helpers/render";
import { useShortfall, useTierShortfall } from "./useShortfall";

const item = (
  tier: "committed" | "discretionary",
  id: string,
  itemName: string,
  dueDate: string,
  amount: number
) => ({
  itemType: `${tier}_item` as const,
  itemId: id,
  itemName,
  tierKey: tier,
  dueDate,
  amount,
});

const samplePayload: CashflowShortfall = {
  items: [
    item("committed", "c1", "Council Tax", "2026-05-08", 420),
    item("discretionary", "d1", "Holiday", "2026-05-15", 600),
  ],
  balanceToday: 540,
  lowest: { value: -123, date: "2026-05-08" },
  linkedAccountCount: 2,
};

const render = <R,>(hook: () => R, payload: CashflowShortfall = samplePayload) => {
  server.use(mockRoute("GET /api/cashflow/shortfall", payload));
  return renderHookWithProviders(hook, { router: false });
};

describe("useShortfall", () => {
  it("fetches and returns the shortfall payload", async () => {
    const { result } = render(() => useShortfall());
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.items).toHaveLength(2);
  });
});

describe("useTierShortfall", () => {
  it("filters items to the requested tier and computes daysToFirst", async () => {
    const { result } = render(() => useTierShortfall("committed"));
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.items[0]?.itemId).toBe("c1");
    expect(result.current.count).toBe(1);
    expect(typeof result.current.daysToFirst).toBe("number");
    expect(result.current.isLive).toBe(true);
  });

  it("returns isLive=false when there are no linked accounts", async () => {
    const { result } = render(() => useTierShortfall("committed"), {
      ...samplePayload,
      items: [],
      linkedAccountCount: 0,
    });
    await waitFor(() => expect(result.current.isLive).toBe(false));
    expect(result.current.count).toBe(0);
  });

  it("returns isLive=false when isSnapshot=true (does not fetch)", () => {
    const { result } = render(() => useTierShortfall("committed", { isSnapshot: true }));
    expect(result.current.isLive).toBe(false);
    expect(result.current.count).toBe(0);
  });
});
