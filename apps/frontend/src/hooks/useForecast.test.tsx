import { describe, it, expect } from "bun:test";
import { renderHookWithProviders } from "@/test/helpers/render";
import { waitFor } from "@testing-library/react";
import { server } from "@/test/msw/server";
import { mockError, mockRoute } from "@/test/msw/contract";
import { useForecast } from "./useForecast";

describe("useForecast", () => {
  it("returns forecast data on success", async () => {
    server.use(
      mockRoute("GET /api/forecast", {
        netWorth: [{ year: 2026, nominal: 50000, real: 50000 }],
        surplus: [{ year: 2026, cumulative: 0 }],
        savings: [{ year: 2026, balance: 0 }],
        stocksAndShares: [{ year: 2026, balance: 0 }],
        retirement: [],
        monthlyContributionsByScope: { netWorth: 0, retirement: 0, savings: 0, stocksAndShares: 0 },
      })
    );
    const { result } = renderHookWithProviders(() => useForecast(10), { router: false });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.netWorth[0]?.nominal).toBe(50000);
  });

  it("exposes error state on fetch failure", async () => {
    server.use(mockError("GET /api/forecast", 500, "Internal server error"));
    const { result } = renderHookWithProviders(() => useForecast(10), { router: false });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
