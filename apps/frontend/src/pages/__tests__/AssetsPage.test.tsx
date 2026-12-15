/**
 * AssetsPage — URL ?add= handling, the add-asset flow driven through real
 * typing/clicking (asserting the submitted createAsset payload), and the
 * serious/critical axe policy against the fully-rendered page.
 */
import { describe, it, expect, mock, beforeEach } from "bun:test";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/helpers/render";
import { expectNoA11yViolations } from "@/test/helpers/axe";
import AssetsPage from "../AssetsPage";

// Capture the payload the page submits so we assert real outcomes.
const createAssetMutate = mock(async (payload: Record<string, unknown>) => ({
  id: "new-asset",
  ...payload,
}));

const listQuery = () => ({
  data: [],
  isLoading: false,
  isError: false,
  refetch: async () => {},
});
const idle = () => ({ isPending: false, mutate: () => {}, mutateAsync: async () => {} });
const kindHooks = (create: () => unknown) => ({
  useByType: mock(listQuery),
  useCreate: mock(create),
  useUpdate: mock(idle),
  useDelete: mock(idle),
  useRecordBalance: mock(idle),
  useConfirm: mock(idle),
});
const holdingHooks = {
  asset: kindHooks(() => ({ isPending: false, mutateAsync: createAssetMutate })),
  account: kindHooks(idle),
};

mock.module("../../hooks/useAssets.js", () => ({
  useAssetsSummary: mock(() => ({ data: null, isLoading: false })),
  useAllAccounts: mock(() => ({ data: [], isLoading: false })),
  holdingHooks,
  holdingHooksFor: (kind: "asset" | "account") => holdingHooks[kind],
}));

mock.module("@/hooks/useSettings", () => ({
  useSettings: mock(() => ({ data: { showPence: false } })),
  useHouseholdMembers: mock(() => ({ data: [] })),
  getStalenessMonths: mock(() => 12),
}));

mock.module("@/hooks/useHousehold", () => ({
  useHouseholdMembers: mock(() => ({ data: [], isLoading: false })),
}));

const renderAt = (search = "") =>
  renderWithProviders(<AssetsPage />, { initialEntries: [`/assets${search}`] });

beforeEach(() => createAssetMutate.mockClear());

describe("AssetsPage ?add=asset and the add-asset flow (userEvent)", () => {
  it("does not show the add form without ?add", () => {
    renderAt();
    expect(screen.queryByLabelText("Name")).toBeNull();
  });

  it("submits the typed name, value and growth rate when the user fills and saves", async () => {
    const user = userEvent.setup();
    // ?add=asset opens the add form on the Property (default) view.
    renderAt("?add=asset");
    const saveButton = screen.getByRole("button", { name: /^save$/i }) as HTMLButtonElement;
    // Save is guarded until a name exists.
    expect(saveButton.disabled).toBe(true);
    await user.type(screen.getByLabelText("Name"), "Family Home");
    await user.type(screen.getByLabelText("Equity value"), "350000");
    await user.type(screen.getByLabelText("Growth rate"), "3.5");
    expect(saveButton.disabled).toBe(false);
    await user.click(saveButton);

    await waitFor(() => expect(createAssetMutate).toHaveBeenCalledTimes(1));
    expect(createAssetMutate.mock.calls[0]![0]).toMatchObject({
      name: "Family Home",
      type: "Property",
      initialValue: 350000,
      growthRatePct: 3.5,
    });
  });

  it("does not submit when the user opens then cancels the add form", async () => {
    const user = userEvent.setup();
    renderAt("?add=asset");
    await user.type(screen.getByLabelText("Name"), "Discarded");
    await user.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(createAssetMutate).not.toHaveBeenCalled();
  });
});

describe("AssetsPage — a11y (serious/critical)", () => {
  it.each([
    ["the default view", ""],
    ["the add-asset form open", "?add=asset"],
  ])("has no serious/critical axe violations in %s", async (_label, search) => {
    const { container } = renderAt(search);
    if (search) await screen.findByLabelText("Name");
    await expectNoA11yViolations(container);
  });
});
