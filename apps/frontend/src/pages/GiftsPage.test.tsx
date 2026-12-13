import { describe, it, expect, mock } from "bun:test";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import GiftsPage from "./GiftsPage";

mock.module("@/hooks/useGifts", () => ({
  useGiftsState: () => ({
    isLoading: false,
    data: {
      mode: "synced",
      year: 2026,
      isReadOnly: false,
      budget: {
        annualBudget: 1000,
        planned: 0,
        spent: 0,
        plannedOverBudgetBy: 0,
        spentOverBudgetBy: 0,
      },
      people: [
        {
          id: "p1",
          name: "Mum",
          isHouseholdMember: false,
          plannedCount: 0,
          boughtCount: 0,
          plannedTotal: 0,
          spentTotal: 0,
          hasOverspend: false,
          sortOrder: 0,
          notes: null,
        },
      ],
      rolloverPending: false,
    },
  }),
  useGiftsYears: () => ({ data: [2026], isLoading: false }),
}));
mock.module("@/components/gifts/GiftsModePanel", () => ({
  GiftsModePanel: () => <div data-testid="gifts-mode" />,
}));
mock.module("@/components/gifts/UpcomingModePanel", () => ({
  UpcomingModePanel: () => <div data-testid="upcoming-mode" />,
}));
mock.module("@/components/gifts/ConfigModePanel", () => ({
  ConfigModePanel: () => <div data-testid="config-mode" />,
}));
mock.module("@/components/gifts/YearRolloverBanner", () => ({
  YearRolloverBanner: () => null,
}));

describe("GiftsPage", () => {
  it("renders the gifts mode panel by default", () => {
    renderWithProviders(<GiftsPage />);
    expect(screen.getByTestId("gifts-mode")).toBeInTheDocument();
  });

  it.each(["upcoming", "config"])("switches to %s when the tab is clicked", (mode) => {
    renderWithProviders(<GiftsPage />);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(mode, "i") }));
    expect(screen.getByTestId(`${mode}-mode`)).toBeInTheDocument();
  });
});
