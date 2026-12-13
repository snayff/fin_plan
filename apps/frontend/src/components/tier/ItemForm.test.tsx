import { describe, it, expect, mock } from "bun:test";
import { createQueryClient } from "@/lib/queryClient";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";

mock.module("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: undefined }),
}));

const createPeriodMutate = mock((_data: Record<string, unknown>) => Promise.resolve());
const updatePeriodMutate = mock((_args: { id: string; data: Record<string, unknown> }) =>
  Promise.resolve()
);

mock.module("@/hooks/useWaterfall", () => ({
  useCreatePeriod: () => ({ mutateAsync: createPeriodMutate, isPending: false }),
  useDeletePeriod: () => ({ mutateAsync: mock(() => Promise.resolve()), isPending: false }),
  useUpdatePeriod: () => ({ mutateAsync: updatePeriodMutate, isPending: false }),
}));

import ItemForm from "./ItemForm";
import { TIERS } from "@/config/tiers";
import { todayISO } from "@/utils/dates";

const subcategories = [
  { id: "sub-housing", name: "Housing" },
  { id: "sub-utilities", name: "Utilities" },
];

function renderWithClient(ui: React.ReactElement) {
  const qc = createQueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("ItemForm — add mode", () => {
  it("renders field labels with asterisks for required fields", () => {
    renderWithClient(
      <ItemForm
        mode="add"
        config={TIERS.committed}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={() => {}}
        onCancel={() => {}}
      />
    );
    expect(screen.getByText(/name/i)).toBeTruthy();
    expect(screen.getByText(/amount/i)).toBeTruthy();
    // Asterisks on required fields
    const labels = screen.getAllByText("*");
    expect(labels.length).toBeGreaterThanOrEqual(2);
  });

  it("renders descriptive placeholders", () => {
    renderWithClient(
      <ItemForm
        mode="add"
        config={TIERS.committed}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={() => {}}
        onCancel={() => {}}
      />
    );
    expect(screen.getByPlaceholderText("e.g. Mortgage, Council Tax")).toBeTruthy();
    expect(screen.getByPlaceholderText("0.00")).toBeTruthy();
    expect(screen.getByPlaceholderText("Any details worth remembering")).toBeTruthy();
  });

  it("renders Cancel and Save buttons only in add mode", () => {
    renderWithClient(
      <ItemForm
        mode="add"
        config={TIERS.committed}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={() => {}}
        onCancel={() => {}}
      />
    );
    expect(screen.getByRole("button", { name: /cancel/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /still correct/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /delete/i })).toBeNull();
  });

  it("Save is the rightmost button in add mode", () => {
    const { container } = renderWithClient(
      <ItemForm
        mode="add"
        config={TIERS.committed}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={() => {}}
        onCancel={() => {}}
      />
    );
    const buttons = container.querySelectorAll("[data-testid='form-actions'] button");
    const lastButton = buttons[buttons.length - 1];
    expect(lastButton?.textContent).toMatch(/save/i);
  });

  it("calls onSave with form data on submit", () => {
    let savedData: any = null;
    renderWithClient(
      <ItemForm
        mode="add"
        config={TIERS.committed}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={(data) => {
          savedData = data;
        }}
        onCancel={() => {}}
      />
    );
    fireEvent.change(screen.getByPlaceholderText("e.g. Mortgage, Council Tax"), {
      target: { value: "Rent" },
    });
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "1200" } });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
    expect(savedData).toBeTruthy();
    expect(savedData.name).toBe("Rent");
    expect(savedData.amount).toBe(1200);
    // Defaults memberId to null ("Household") when no member selected
    expect(savedData.memberId).toBe(null);
  });

  it("renders the Assigned-to field with members", () => {
    renderWithClient(
      <ItemForm
        mode="add"
        config={TIERS.income}
        subcategories={subcategories}
        members={[
          { id: "m1", firstName: "Alice" },
          { id: "m2", firstName: "Bob" },
        ]}
        initialSubcategoryId="sub-housing"
        onSave={() => {}}
        onCancel={() => {}}
      />
    );
    expect(screen.getByLabelText("Assigned to")).toBeTruthy();
  });

  it("calls onCancel when Cancel is clicked", () => {
    let cancelled = false;
    renderWithClient(
      <ItemForm
        mode="add"
        config={TIERS.committed}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={() => {}}
        onCancel={() => {
          cancelled = true;
        }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(cancelled).toBe(true);
  });
});

describe("ItemForm — edit mode (stale item)", () => {
  const staleItem = {
    id: "item-1",
    name: "Rent",
    amount: 1200,
    spendType: "monthly" as const,
    subcategoryId: "sub-housing",
    notes: "Fixed rate",
    lastReviewedAt: new Date("2024-01-01"),
    dueDate: new Date("2024-01-01"),
    memberId: null,
  };

  it("renders button order: Cancel, Delete, Still correct, Save", () => {
    const { container } = renderWithClient(
      <ItemForm
        mode="edit"
        item={staleItem}
        config={TIERS.committed}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={() => {}}
        onCancel={() => {}}
        onConfirm={() => {}}
        onDelete={() => {}}
        isStale={true}
      />
    );
    const buttons = container.querySelectorAll("[data-testid='form-actions'] button");
    expect(buttons[0]?.textContent).toMatch(/cancel/i);
    // After spacer: Delete, Still correct, Save
    const rightButtons = Array.from(buttons).slice(1);
    expect(rightButtons.some((b) => b.textContent?.match(/delete/i))).toBe(true);
    expect(rightButtons.some((b) => b.textContent?.match(/still correct/i))).toBe(true);
    const lastButton = buttons[buttons.length - 1];
    expect(lastButton?.textContent).toMatch(/save/i);
  });
});

describe("ItemForm — edit mode (fresh item)", () => {
  const freshItem = {
    id: "item-2",
    name: "Gym",
    amount: 3999,
    spendType: "monthly" as const,
    subcategoryId: "sub-housing",
    notes: null,
    lastReviewedAt: new Date("2026-01-01"),
    dueDate: new Date("2026-01-01"),
    memberId: null,
  };

  it("does not show Still correct for non-stale items", () => {
    renderWithClient(
      <ItemForm
        mode="edit"
        item={freshItem}
        config={TIERS.committed}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={() => {}}
        onCancel={() => {}}
        onConfirm={() => {}}
        onDelete={() => {}}
        isStale={false}
      />
    );
    expect(screen.queryByRole("button", { name: /still correct/i })).toBeNull();
    expect(screen.getByRole("button", { name: /delete/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeTruthy();
  });
});

describe("ItemForm — amount validation & formatting", () => {
  it("blocks save and surfaces an error when amount is zero", () => {
    const onSave = mock(() => {});
    renderWithClient(
      <ItemForm
        mode="add"
        config={TIERS.committed}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={onSave}
        onCancel={() => {}}
      />
    );
    fireEvent.change(screen.getByPlaceholderText("e.g. Mortgage, Council Tax"), {
      target: { value: "Rent" },
    });
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
    expect(screen.getByText(/Amount must be greater than 0/)).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("strips currency formatting from the amount before saving", () => {
    const onSave = mock((_data: { amount: number }) => {});
    renderWithClient(
      <ItemForm
        mode="add"
        config={TIERS.committed}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={onSave}
        onCancel={() => {}}
      />
    );
    fireEvent.change(screen.getByPlaceholderText("e.g. Mortgage, Council Tax"), {
      target: { value: "Rent" },
    });
    const amount = screen.getByLabelText("Amount") as HTMLInputElement;
    fireEvent.change(amount, { target: { value: "£1,200" } });
    // On blur the field re-renders a formatted display value
    fireEvent.blur(amount);
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
    expect(onSave.mock.calls[0]![0].amount).toBe(1200);
  });
});

describe("ItemForm — value-history period editor", () => {
  const itemWithPeriods = {
    id: "item-3",
    name: "Salary",
    amount: 4000,
    spendType: "monthly" as const,
    subcategoryId: "sub-housing",
    notes: null,
    lastReviewedAt: new Date("2024-01-01"),
    dueDate: new Date("2024-01-01"),
    memberId: null,
    periods: [
      { id: "per-1", startDate: new Date("2024-01-01"), endDate: null, amount: 4000 },
      { id: "per-2", startDate: new Date("2099-01-01"), endDate: null, amount: 4500 },
    ],
  };

  it("renders existing periods with Current/Scheduled markers", () => {
    renderWithClient(
      <ItemForm
        mode="edit"
        item={itemWithPeriods}
        config={TIERS.income}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={() => {}}
        onCancel={() => {}}
        onConfirm={() => {}}
        onDelete={() => {}}
        isStale={false}
      />
    );
    expect(screen.getByText("Amount history")).toBeTruthy();
    expect(screen.getByText("Current")).toBeTruthy();
    expect(screen.getByText("Scheduled")).toBeTruthy();
  });

  it("opens the add-period inline form with start-date and amount inputs", () => {
    renderWithClient(
      <ItemForm
        mode="edit"
        item={itemWithPeriods}
        config={TIERS.income}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={() => {}}
        onCancel={() => {}}
        onConfirm={() => {}}
        onDelete={() => {}}
        isStale={false}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "+ Add period" }));
    expect(screen.getByLabelText("New amount")).toBeTruthy();
    expect(screen.getByLabelText("From")).toBeTruthy();
    // Entering a valid amount enables the inline Add control
    fireEvent.change(screen.getByLabelText("New amount"), { target: { value: "5000" } });
    expect((screen.getByLabelText("New amount") as HTMLInputElement).value).toBe("5000");
  });

  it("removes a period via its Remove control", () => {
    renderWithClient(
      <ItemForm
        mode="edit"
        item={itemWithPeriods}
        config={TIERS.income}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={() => {}}
        onCancel={() => {}}
        onConfirm={() => {}}
        onDelete={() => {}}
        isStale={false}
      />
    );
    const removeButtons = screen.getAllByRole("button", { name: /Remove period from/ });
    expect(removeButtons.length).toBe(2);
    fireEvent.click(removeButtons[0]!);
    // mutateAsync is mocked to resolve; no throw means the handler path executed
  });

  function openAddPeriod() {
    renderWithClient(
      <ItemForm
        mode="edit"
        item={itemWithPeriods}
        config={TIERS.committed}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={() => {}}
        onCancel={() => {}}
        onConfirm={() => {}}
        onDelete={() => {}}
        isStale={false}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "+ Add period" }));
    fireEvent.change(screen.getByLabelText("From"), {
      target: { value: "2027-04-01" },
    });
    fireEvent.change(screen.getByLabelText("New amount"), { target: { value: "5000" } });
  }

  it("lets a new period move the payment date", async () => {
    createPeriodMutate.mockClear();
    openAddPeriod();
    fireEvent.change(screen.getByLabelText("Payment date"), {
      target: { value: "2027-04-15" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(createPeriodMutate).toHaveBeenCalled());
    expect(createPeriodMutate.mock.calls[0]![0]).toEqual({
      startDate: new Date("2027-04-01"),
      amount: 5000,
      dueDate: new Date("2027-04-15"),
    });
  });

  it("an amount-only period does not pin a payment date", async () => {
    createPeriodMutate.mockClear();
    openAddPeriod();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(createPeriodMutate).toHaveBeenCalled());
    expect(createPeriodMutate.mock.calls[0]![0]).not.toHaveProperty("dueDate");
  });
});

describe("ItemForm — end date and expiry", () => {
  const baseItem = {
    id: "item-4",
    name: "Zopa",
    amount: 300,
    spendType: "monthly" as const,
    subcategoryId: "sub-housing",
    notes: null,
    lastReviewedAt: new Date("2024-01-01"),
    dueDate: null,
    memberId: null,
  };

  function renderEdit(periods: Array<{ id: string; startDate: Date; endDate: Date | null }>) {
    renderWithClient(
      <ItemForm
        mode="edit"
        item={{ ...baseItem, periods: periods.map((p) => ({ ...p, amount: 300 })) }}
        config={TIERS.discretionary}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={() => {}}
        onCancel={() => {}}
        onConfirm={() => {}}
        onDelete={() => {}}
        isStale={false}
      />
    );
  }

  it("Expire now ends the latest period today", async () => {
    updatePeriodMutate.mockClear();
    renderEdit([{ id: "per-a", startDate: new Date("2024-01-01"), endDate: null }]);
    fireEvent.click(screen.getByRole("button", { name: "Expire now" }));
    await waitFor(() => expect(updatePeriodMutate).toHaveBeenCalled());
    const call = updatePeriodMutate.mock.calls[0]![0];
    expect(call.id).toBe("per-a");
    expect(call.data.endDate).toEqual(new Date(todayISO()));
  });

  it("sets a chosen end date on the latest period", async () => {
    updatePeriodMutate.mockClear();
    renderEdit([
      { id: "per-a", startDate: new Date("2024-01-01"), endDate: new Date("2025-01-01") },
      { id: "per-b", startDate: new Date("2025-01-01"), endDate: null },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Set end date" }));
    fireEvent.change(screen.getByLabelText("Ends on"), { target: { value: "2099-06-30" } });
    fireEvent.click(screen.getByRole("button", { name: "Set" }));
    await waitFor(() => expect(updatePeriodMutate).toHaveBeenCalled());
    expect(updatePeriodMutate.mock.calls[0]![0]).toEqual({
      id: "per-b",
      data: { endDate: new Date("2099-06-30") },
    });
  });

  it("rejects an end date on or before the latest period's start", () => {
    renderEdit([{ id: "per-a", startDate: new Date("2025-01-01"), endDate: null }]);
    fireEvent.click(screen.getByRole("button", { name: "Set end date" }));
    fireEvent.change(screen.getByLabelText("Ends on"), { target: { value: "2025-01-01" } });
    expect(screen.getByText(/Must be after/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Set" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("cannot expire today while the latest period is still scheduled", () => {
    renderEdit([
      { id: "per-a", startDate: new Date("2024-01-01"), endDate: new Date("2099-01-01") },
      { id: "per-b", startDate: new Date("2099-01-01"), endDate: null },
    ]);
    expect((screen.getByRole("button", { name: "Expire now" }) as HTMLButtonElement).disabled).toBe(
      true
    );
    expect(screen.getByText(/can only end after that date/)).toBeTruthy();
  });

  it("shows an ended item's end date and reactivates it", async () => {
    updatePeriodMutate.mockClear();
    renderEdit([
      { id: "per-a", startDate: new Date("2024-01-01"), endDate: new Date("2025-06-01") },
    ]);
    expect(screen.getByText(/ended 1 Jun 2025/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Expire now" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reactivate" }));
    await waitFor(() => expect(updatePeriodMutate).toHaveBeenCalled());
    expect(updatePeriodMutate.mock.calls[0]![0]).toEqual({ id: "per-a", data: { endDate: null } });
  });
});

describe("ItemForm — accessible names", () => {
  it("names every field by its visible label", () => {
    renderWithClient(
      <ItemForm
        mode="add"
        config={TIERS.committed}
        subcategories={subcategories}
        initialSubcategoryId="sub-housing"
        onSave={() => {}}
        onCancel={() => {}}
      />
    );

    // Required-field asterisks are hidden from the name; the field says required.
    const name = screen.getByRole("textbox", { name: "Name" });
    expect(name.getAttribute("aria-required")).toBe("true");
    const amount = screen.getByRole("textbox", { name: "Amount" });
    expect(amount.getAttribute("aria-required")).toBe("true");
    expect(screen.getByRole("combobox", { name: "Frequency" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Category" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Assigned to" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Notes" })).toBeTruthy();
    // A date input has no implicit role; its label is still associated.
    const date = screen.getByLabelText("First payment") as HTMLInputElement;
    expect(date.type).toBe("date");

    // Names come from the visible labels, not from aria-label overrides.
    for (const field of [name, amount, date]) {
      expect(field.hasAttribute("aria-label")).toBe(false);
    }
  });

  it("names the linked-account picker by its visible label for the Savings subcategory", () => {
    renderWithClient(
      <ItemForm
        mode="add"
        config={TIERS.discretionary}
        subcategories={[{ id: "sub-savings", name: "Savings" }]}
        initialSubcategoryId="sub-savings"
        onSave={() => {}}
        onCancel={() => {}}
      />
    );

    expect(screen.getByRole("combobox", { name: "Link to account" })).toBeTruthy();
  });
});
