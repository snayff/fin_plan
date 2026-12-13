import { describe, it, expect, mock } from "bun:test";
import { render, screen } from "@testing-library/react";
import { TierRow } from "./TierRow";
import { columnCount } from "./tierRowFormat";

type Tier = "income" | "committed" | "discretionary";

const mockItem = {
  id: "inc-1",
  name: "Ben — Salary",
  amount: 4200,
  spendType: "monthly" as const,
  subcategoryId: "sub-1",
  notes: null,
  dueDate: null,
  memberId: null,
  lastReviewedAt: new Date(),
  createdAt: new Date(),
  sortOrder: 0,
};

function renderRow(tier: Tier, overrides: object = {}, members: object[] = []) {
  return render(
    <table>
      <tbody>
        <TierRow
          tier={tier}
          item={{ ...mockItem, ...overrides } as any}
          members={members as any}
          showPence={false}
          onSaveName={mock(() => Promise.resolve())}
          onSaveAmount={mock(() => Promise.resolve())}
          onDelete={mock(() => Promise.resolve())}
        />
      </tbody>
    </table>
  );
}

const cell = (id: string) => screen.getByTestId(id).textContent;

describe("TierRow", () => {
  it("renders name/amount inputs, 'Household' for a null member, and the trash button", () => {
    renderRow("income");
    expect(screen.getByDisplayValue("Ben — Salary")).toBeInTheDocument();
    expect(screen.getByDisplayValue("4200")).toBeInTheDocument();
    expect(screen.getByText("Household")).toBeInTheDocument();
    expect(screen.getByTestId("row-delete-btn")).toBeInTheDocument();
  });

  it("resolves member firstName from memberId on committed tier", () => {
    renderRow("committed", { memberId: "m1" }, [
      { id: "m1", firstName: "Alice", name: "Alice Smith" },
    ]);
    expect(screen.getByText("Alice")).toBeInTheDocument();
  });

  it.each([
    ["does not divide monthly amounts again", "committed", 1200, "monthly", "£1,200"],
    ["divides yearly amounts by 12", "committed", 1200, "yearly", "£100"],
    ["converts non-monthly income to a monthly equivalent", "income", 12000, "yearly", "£1,000"],
  ] as const)("/month column: %s", (_label, tier, amount, spendType, expected) => {
    renderRow(tier, { amount, spendType });
    expect(cell("cell-monthly")).toBe(expected);
  });

  // A due date shows for every cadence, not just yearly.
  it.each([
    ["monthly", null, "—"],
    ["monthly", new Date(2026, 2, 15), "15th"],
    ["yearly", new Date(2026, 2, 15), "15 Mar"],
  ] as const)("Due column for a %s item due %p shows %s", (spendType, dueDate, expected) => {
    renderRow("committed", { spendType, dueDate });
    expect(cell("cell-due")?.trim()).toBe(expected);
  });

  it("renders cells in header order: name, type, cadence, due, member, amount, /month", () => {
    const { container } = renderRow("income", { incomeType: "salary", spendType: "monthly" });
    const cells = Array.from(container.querySelectorAll("tr:first-child > td"));
    expect(cells).toHaveLength(columnCount("income"));
    expect(cells[1]!.textContent).toBe("Salary");
    expect(cells[2]!.textContent).toBe("Monthly");
    expect(cells[4]!.textContent).toBe("Household");
    expect(cells[5]!.querySelector("input")?.getAttribute("aria-label")).toBe("Amount");
  });
});
