import { describe, it, expect, mock } from "bun:test";
import { renderWithProviders } from "@/test/helpers/render";
import { screen } from "@testing-library/react";
import { expectNoA11yViolations } from "@/test/helpers/axe";
import IncomePage from "./IncomePage";
import CommittedPage from "./CommittedPage";
import DiscretionaryPage from "./DiscretionaryPage";

const subcategoryNames: Record<string, string> = {
  income: "Salary",
  committed: "Housing",
  discretionary: "Dining Out",
};

mock.module("@/hooks/useWaterfall", () => ({
  useSubcategories: (tier: string) => ({
    isLoading: false,
    data: [
      { id: `sub-${tier}`, name: subcategoryNames[tier], tier, sortOrder: 0, isLocked: false },
    ],
  }),
  useTierItems: () => ({ isLoading: false, data: [] }),
}));

describe.each([
  ["income", IncomePage],
  ["committed", CommittedPage],
  ["discretionary", DiscretionaryPage],
] as const)("%s page", (tier, Page) => {
  it(`renders the ${tier} tier page with its subcategory, with no serious/critical axe violations`, async () => {
    const { container } = renderWithProviders(<Page />, { initialEntries: [`/${tier}`] });
    await screen.findByTestId(`tier-page-${tier}`);
    expect(screen.getAllByText(subcategoryNames[tier]!).length).toBeGreaterThan(0);
    await expectNoA11yViolations(container);
  });
});
