import { describe, it, expect, mock } from "bun:test";
import { screen, fireEvent } from "@testing-library/react";
import { AssetAccountRow } from "../AssetAccountRow";
import { renderWithProviders } from "@/test/helpers/render";
import type { AssetItem, AccountItem } from "@finplan/shared";

const STALE_DATE = "2020-01-01T00:00:00.000Z";

function makeAsset(overrides: Partial<AssetItem> = {}): AssetItem {
  return {
    id: "as1",
    name: "Family Home",
    type: "Property",
    householdId: "h1",
    memberId: null,
    growthRatePct: null,
    lastReviewedAt: null,
    disposedAt: null,
    disposalAccountId: null,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
    currentBalance: 250000,
    currentBalanceDate: "2025-06-01T00:00:00.000Z",
    balances: [],
    ...overrides,
  };
}

function makeAccount(overrides: Partial<AccountItem> = {}): AccountItem {
  return {
    id: "ac1",
    name: "Joint Current",
    type: "Current",
    householdId: "h1",
    memberId: null,
    growthRatePct: null,
    lastReviewedAt: null,
    disposedAt: null,
    disposalAccountId: null,
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
    currentBalance: 5000,
    currentBalanceDate: null,
    monthlyContribution: 0,
    monthlyContributionLimit: null,
    isISA: false,
    isCashflowLinked: false,
    isaYearContribution: null,
    spareMonthly: null,
    isOverCap: false,
    hasSpareCapacityNudge: false,
    higherRateTarget: null,
    effectiveGrowthRatePct: null,
    linkedItems: [],
    balances: [],
    ...overrides,
  };
}

type RowProps = Partial<React.ComponentProps<typeof AssetAccountRow>>;

function renderRow(
  item: AssetItem | AccountItem,
  itemKind: "asset" | "account",
  props: RowProps = {}
) {
  const noop = () => mock(() => {});
  renderWithProviders(
    <AssetAccountRow
      item={item}
      itemKind={itemKind}
      stalenessThresholdMonths={12}
      isExpanded={false}
      isEditing={false}
      isRecording={false}
      isSavingEdit={false}
      isSavingRecord={false}
      isSavingConfirm={false}
      onToggle={noop()}
      onStartEdit={noop()}
      onStartRecord={noop()}
      onCancelEdit={noop()}
      onCancelRecord={noop()}
      onDeleteRequest={noop()}
      onConfirm={noop()}
      onSaveEdit={noop()}
      onSaveRecord={noop()}
      {...props}
    />
  );
}
const renderAsset = (o: Partial<AssetItem> = {}, props?: RowProps) =>
  renderRow(makeAsset(o), "asset", props);
const renderAccount = (o: Partial<AccountItem> = {}, props?: RowProps) =>
  renderRow(makeAccount(o), "account", props);

const balance = (id: string, value: number, date: string) => ({
  id,
  assetId: "as1",
  value,
  date,
  note: null,
  createdAt: "x",
});

describe("AssetAccountRow — collapsed header", () => {
  it("shows name, 'Never recorded', type · 'Household' metadata, and a /mo contribution badge", () => {
    renderAccount({ currentBalanceDate: null, monthlyContribution: 200 });
    expect(screen.getByText("Joint Current")).toBeInTheDocument();
    expect(screen.getByText("Never recorded")).toBeInTheDocument();
    expect(screen.getByText(/Current · Household/)).toBeInTheDocument();
    expect(screen.getByText(/\/mo/)).toBeInTheDocument();
  });

  it.each([
    [false, 1],
    [true, 0],
  ])("header click while isEditing=%p calls onToggle %d time(s)", (isEditing, times) => {
    const onToggle = mock(() => {});
    renderAccount({}, { isEditing, onToggle });
    fireEvent.click(screen.getByRole("button", { name: /Joint Current/ }));
    expect(onToggle).toHaveBeenCalledTimes(times);
  });

  it.each([
    ["past the staleness threshold", { lastReviewedAt: STALE_DATE }],
    ["over its cap", { isOverCap: true }],
  ])("shows the stale dot when an account is %s", (_label, o) => {
    renderAccount(o);
    expect(screen.getByTestId("account-row-dot-ac1")).toBeInTheDocument();
  });

  it.each([
    ["Disposed", "2020-03-01T00:00:00.000Z"],
    ["Sells", "2099-03-01T00:00:00.000Z"],
  ])("renders a '%s' tag for an asset disposal on %s", (tag, disposedAt) => {
    renderAsset({ disposedAt });
    expect(screen.getByText(new RegExp(tag))).toBeInTheDocument();
  });
});

describe("AssetAccountRow — expanded accordion", () => {
  it("shows an empty balance-history message when there are no balances", () => {
    renderAsset({}, { isExpanded: true });
    expect(screen.getByText(/No balances recorded yet/)).toBeInTheDocument();
  });

  it("lists recorded balances", () => {
    renderAsset(
      {
        balances: [
          balance("b1", 1000, "2025-01-01T00:00:00.000Z"),
          balance("b2", 2000, "2025-02-01T00:00:00.000Z"),
        ],
      },
      { isExpanded: true }
    );
    expect(screen.getByText("Balance History")).toBeInTheDocument();
    expect(screen.getByText("£1,000")).toBeInTheDocument();
    expect(screen.getByText("£2,000")).toBeInTheDocument();
  });

  it("shows a Last Reviewed row when the item is stale", () => {
    renderAsset({ lastReviewedAt: STALE_DATE }, { isExpanded: true });
    expect(screen.getByText("Last Reviewed")).toBeInTheDocument();
    expect(screen.getByText(/months ago/)).toBeInTheDocument();
  });

  it("renders linked contributions with a total when no cap is set", () => {
    renderAccount(
      {
        monthlyContribution: 300,
        linkedItems: [
          {
            id: "li1",
            name: "Pension",
            spendType: "monthly",
            amount: 300,
            lumpSumExceedsCap: false,
          },
        ],
      },
      { isExpanded: true }
    );
    expect(screen.getByText("Monthly Contributions")).toBeInTheDocument();
    expect(screen.getByText("Pension")).toBeInTheDocument();
    expect(screen.getByText("Total/mo")).toBeInTheDocument();
  });

  it("renders an over-cap warning when contributions exceed the limit", () => {
    renderAccount(
      {
        monthlyContribution: 600,
        monthlyContributionLimit: 500,
        isOverCap: true,
        linkedItems: [
          { id: "li1", name: "ISA", spendType: "monthly", amount: 600, lumpSumExceedsCap: true },
        ],
      },
      { isExpanded: true }
    );
    expect(screen.getByText(/Over cap by/)).toBeInTheDocument();
    expect(screen.getByText(/over cap \(raw\)/)).toBeInTheDocument();
  });

  it("shows Record Balance and Edit actions, wired to their handlers", () => {
    const onStartRecord = mock(() => {});
    const onStartEdit = mock(() => {});
    renderAsset({}, { isExpanded: true, onStartRecord, onStartEdit });
    fireEvent.click(screen.getByRole("button", { name: "Record Balance" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(onStartRecord).toHaveBeenCalledTimes(1);
    expect(onStartEdit).toHaveBeenCalledTimes(1);
  });

  it("renders the inline record form when recording", () => {
    renderAsset({}, { isExpanded: true, isRecording: true });
    expect(screen.getByLabelText(/New value|Value/i)).toBeInTheDocument();
  });
});

describe("AssetAccountRow — editing", () => {
  it("renders the AssetForm for an asset and propagates onSaveEdit on save", () => {
    const onSaveEdit = mock(() => {});
    renderAsset({}, { isEditing: true, onSaveEdit });
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSaveEdit).toHaveBeenCalledTimes(1);
  });

  it("renders the AccountForm in edit mode for an ISA account with the zero handler", () => {
    renderAccount(
      { type: "Savings", isISA: true, isaYearContribution: 1000 },
      { isEditing: true, onZeroIsaContribution: mock(() => {}) }
    );
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
  });
});
