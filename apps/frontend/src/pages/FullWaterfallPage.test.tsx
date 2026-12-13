import { describe, it, expect, mock } from "bun:test";
import { createQueryClient } from "@/lib/queryClient";
import { renderWithProviders } from "@/test/helpers/render";
import { screen, waitFor, fireEvent } from "@testing-library/react";
import { mockApi } from "@/test/mockApi";
import FullWaterfallPage from "./FullWaterfallPage";

// Mutable holder so individual tests can supply a populated summary.
const summaryHolder: { data: unknown } = { data: null };

mock.module("@/hooks/useWaterfall", () => ({
  useFullWaterfall: () => ({
    summary: {
      get data() {
        return summaryHolder.data;
      },
      isLoading: false,
      isError: false,
      refetch: () => {},
    },
    subcategories: { income: [], committed: [], discretionary: [] },
    items: { income: [], committed: [], discretionary: [] },
    isLoading: false,
    isError: false,
  }),
  useCreateSubcategory: () => ({ mutateAsync: async () => {} }),
}));

const api = mockApi();

// Render buttons per tier that trigger the page's save and delete callbacks.
mock.module("@/components/waterfall/WaterfallTierTable", () => ({
  WaterfallTierTable: ({
    tier,
    onSaveAmount,
    onSaveName,
    onDeleteItem,
  }: {
    tier: string;
    onSaveAmount: (id: string, amount: number) => Promise<unknown>;
    onSaveName: (id: string, name: string) => Promise<unknown>;
    onDeleteItem: (id: string) => Promise<unknown>;
  }) => (
    <div>
      <button
        type="button"
        data-testid={`waterfall-tier-${tier}`}
        onClick={() => void onSaveAmount("item-1", 250)}
      >
        save {tier}
      </button>
      <button
        type="button"
        data-testid={`rename-${tier}`}
        onClick={() => void onSaveName("item-1", "Renamed")}
      >
        rename {tier}
      </button>
      <button
        type="button"
        data-testid={`delete-${tier}`}
        onClick={() => void onDeleteItem("item-1")}
      >
        delete {tier}
      </button>
    </div>
  ),
}));

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: null, isLoading: false }),
  useDismissWaterfallTip: () => ({ mutate: () => {} }),
  useHouseholdMembers: () => ({ data: [] }),
}));

describe("FullWaterfallPage", () => {
  it("is a valid React component (function)", () => {
    expect(typeof FullWaterfallPage).toBe("function");
  });

  it("renders without crashing at /waterfall", async () => {
    renderWithProviders(<FullWaterfallPage />, { initialEntries: ["/waterfall"] });
    await waitFor(() => {
      expect(screen.getByTestId("full-waterfall-page")).toBeTruthy();
    });
  });

  it("renders all three tier tables", async () => {
    renderWithProviders(<FullWaterfallPage />, { initialEntries: ["/waterfall"] });
    await waitFor(() => {
      expect(screen.getByTestId("waterfall-tier-income")).toBeTruthy();
      expect(screen.getByTestId("waterfall-tier-committed")).toBeTruthy();
      expect(screen.getByTestId("waterfall-tier-discretionary")).toBeTruthy();
    });
  });

  it("renders the surplus strip", async () => {
    renderWithProviders(<FullWaterfallPage />, { initialEntries: ["/waterfall"] });
    await waitFor(() => {
      expect(screen.getByTestId("surplus-strip")).toBeTruthy();
    });
  });

  it("invalidates waterfall/forecast/cashflow/tier-item caches after a service-layer amount save (#118)", async () => {
    const qc = createQueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
    });
    const invalidateSpy = mock(qc.invalidateQueries.bind(qc));
    qc.invalidateQueries = invalidateSpy as typeof qc.invalidateQueries;
    api.mockClear();

    renderWithProviders(<FullWaterfallPage />, {
      initialEntries: ["/waterfall"],
      queryClient: qc,
    });
    const committedBtn = await screen.findByTestId("waterfall-tier-committed");
    fireEvent.click(committedBtn);

    await waitFor(() => {
      expect(api).toHaveBeenCalledTimes(1);
      expect(api).toHaveBeenCalledWith("POST /api/waterfall/periods", {
        body: expect.objectContaining({
          itemType: "committed_item",
          itemId: "item-1",
          amount: 250,
        }),
      });
    });
    await waitFor(() => {
      const keys = invalidateSpy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
      expect(keys).toContain(JSON.stringify(["waterfall", "summary"]));
      expect(keys).toContain(JSON.stringify(["waterfall", "financial-summary"]));
      expect(keys).toContain(JSON.stringify(["forecast"]));
      expect(keys).toContain(JSON.stringify(["cashflow", "shortfall"]));
      expect(keys).toContain(JSON.stringify(["waterfall", "tier-items", "committed"]));
    });
  });

  it.each([
    ["rename", "income", ["waterfall", "tier-items", "income"], "PATCH /api/waterfall/income/:id"],
    [
      "delete",
      "discretionary",
      ["waterfall", "tier-items", "discretionary"],
      "DELETE /api/waterfall/discretionary/:id",
    ],
  ])(
    "invalidates the tier's caches after a service-layer %s (%s)",
    async (action, tier, tierKey, route) => {
      const qc = createQueryClient({
        defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
      });
      const invalidateSpy = mock(qc.invalidateQueries.bind(qc));
      qc.invalidateQueries = invalidateSpy as typeof qc.invalidateQueries;

      renderWithProviders(<FullWaterfallPage />, {
        initialEntries: ["/waterfall"],
        queryClient: qc,
      });
      fireEvent.click(await screen.findByTestId(`${action}-${tier}`));

      await waitFor(() => {
        const keys = invalidateSpy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
        expect(keys).toContain(JSON.stringify(["waterfall", "summary"]));
        expect(keys).toContain(JSON.stringify(tierKey));
      });
      expect(api.mock.calls.map((c): string => c[0])).toContain(route);
    }
  );

  it("includes non-monthly committed average in committed deduction and surplus", async () => {
    // income 2000; committed monthlyTotal 500 + monthlyAvg12 100 (a yearly £1200 bill)
    // => committed 600; discretionary 400 => surplus 1000.
    summaryHolder.data = {
      income: { total: 2000 },
      committed: { monthlyTotal: 500, monthlyAvg12: 100 },
      discretionary: { total: 400 },
      surplus: { amount: 1000, percentOfIncome: 50 },
    };
    try {
      renderWithProviders(<FullWaterfallPage />, { initialEntries: ["/waterfall"] });
      await waitFor(() => {
        // Connector shows the full committed deduction (£600, not £500).
        expect(screen.getByText(/£600\s+committed/)).toBeTruthy();
      });
      // Surplus strip reflects the amortised committed total: £1,000.
      const strip = screen.getByTestId("surplus-strip");
      expect(strip.textContent).toMatch(/£1,000/);
    } finally {
      summaryHolder.data = null;
    }
  });
});
