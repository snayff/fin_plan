import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { toMonthlyAmount } from "@finplan/shared";
import { formatCurrency } from "@/utils/format";
import { SubcategoryGroup } from "./SubcategoryGroup";

const mortgage = {
  id: "c-1",
  name: "Mortgage",
  amount: 1450,
  spendType: "monthly" as const,
  subcategoryId: "sub-1",
  notes: null,
  dueDate: null,
  lastReviewedAt: new Date(),
  createdAt: new Date(),
  sortOrder: 0,
};

function renderGroup(items: object[] = [mortgage], onAddDraft = () => {}) {
  return render(
    <table>
      <tbody>
        <SubcategoryGroup
          tier="committed"
          subcategory={{ id: "sub-1", name: "Housing", sortOrder: 0 }}
          items={items as any}
          members={[]}
          showPence={false}
          onAddDraft={onAddDraft}
          onDeleteItem={() => Promise.resolve()}
          onSaveName={() => Promise.resolve()}
          onSaveAmount={() => Promise.resolve()}
        />
      </tbody>
    </table>
  );
}

describe("SubcategoryGroup", () => {
  it("renders subcategory name and group total", () => {
    renderGroup();
    expect(screen.getByText("Housing")).toBeInTheDocument();
    expect(screen.getByText(/£1,450\/mo/)).toBeInTheDocument();
  });

  it("computes monthly-equivalent total across mixed frequencies", () => {
    const mixed = [
      [10, "weekly"],
      [300, "quarterly"],
      [1200, "yearly"],
      [500, "one_off"],
    ] as const;
    renderGroup(
      mixed.map(([amount, spendType]) => ({ ...mortgage, id: spendType, amount, spendType }))
    );
    const expected = mixed.reduce((sum, [a, f]) => sum + toMonthlyAmount(a, f), 0);
    expect(
      screen.getByText(new RegExp(`${formatCurrency(expected, false)}/mo`))
    ).toBeInTheDocument();
  });

  it("renders + add ghost row at the end of items", () => {
    const onAddDraft = mock(() => {});
    renderGroup([mortgage], onAddDraft);
    fireEvent.click(screen.getByRole("button", { name: /add item to housing/i }));
    expect(onAddDraft).toHaveBeenCalledWith("sub-1");
  });
});
