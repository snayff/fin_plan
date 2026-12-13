import { describe, it, expect, mock, beforeEach } from "bun:test";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/helpers/render";
import type { ComponentProps } from "react";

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

const { default: ItemForm } = await import("./ItemForm");
const { TIERS } = await import("@/config/tiers");
const { todayISO } = await import("@/utils/dates");

type Props = ComponentProps<typeof ItemForm>;
type Item = NonNullable<Extract<Props, { mode: "edit" }>["item"]>;
// Props is a mode-discriminated union; tests override any subset of either branch.
type Overrides = Partial<
  Record<keyof Props | "item" | "onConfirm" | "onDelete" | "isStale", unknown>
>;

const subcategories = [
  { id: "sub-housing", name: "Housing" },
  { id: "sub-utilities", name: "Utilities" },
];

function renderForm(overrides: Overrides = {}) {
  const props = {
    mode: "add",
    config: TIERS.committed,
    subcategories,
    initialSubcategoryId: "sub-housing",
    onSave: () => {},
    onCancel: () => {},
    ...overrides,
  } as Props;
  return renderWithProviders(<ItemForm {...props} />);
}

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: "item-1",
    name: "Rent",
    amount: 1200,
    spendType: "monthly",
    subcategoryId: "sub-housing",
    notes: null,
    lastReviewedAt: new Date("2024-01-01"),
    dueDate: new Date("2024-01-01"),
    memberId: null,
    ...overrides,
  } as Item;
}

function renderEdit(item: Item, props: Overrides = {}) {
  return renderForm({
    mode: "edit",
    item,
    onConfirm: () => {},
    onDelete: () => {},
    isStale: false,
    ...props,
  });
}

const actionButtons = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("[data-testid='form-actions'] button"));
const fillName = (value = "Rent") =>
  fireEvent.change(screen.getByPlaceholderText("e.g. Mortgage, Council Tax"), {
    target: { value },
  });
const clickSave = () => fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

beforeEach(() => {
  createPeriodMutate.mockClear();
  updatePeriodMutate.mockClear();
});

describe("ItemForm — add mode", () => {
  it("renders labels, required asterisks and descriptive placeholders", () => {
    renderForm();
    expect(screen.getByText(/name/i)).toBeTruthy();
    expect(screen.getByText(/amount/i)).toBeTruthy();
    expect(screen.getAllByText("*").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByPlaceholderText("e.g. Mortgage, Council Tax")).toBeTruthy();
    expect(screen.getByPlaceholderText("0.00")).toBeTruthy();
    expect(screen.getByPlaceholderText("Any details worth remembering")).toBeTruthy();
  });

  it("renders only Cancel and Save, with Save rightmost", () => {
    const { container } = renderForm();
    expect(screen.getByRole("button", { name: /cancel/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /still correct/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /delete/i })).toBeNull();
    expect(actionButtons(container).at(-1)?.textContent).toMatch(/save/i);
  });

  it("calls onSave with form data on submit, defaulting memberId to null", () => {
    const onSave = mock((_data: { name: string; amount: number; memberId: string | null }) => {});
    renderForm({ onSave });
    fillName();
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "1200" } });
    clickSave();
    expect(onSave.mock.calls[0]![0]).toMatchObject({ name: "Rent", amount: 1200, memberId: null });
  });

  it("renders the Assigned-to field with members", () => {
    renderForm({
      config: TIERS.income,
      members: [
        { id: "m1", firstName: "Alice" },
        { id: "m2", firstName: "Bob" },
      ],
    });
    expect(screen.getByLabelText("Assigned to")).toBeTruthy();
  });

  it("calls onCancel when Cancel is clicked", () => {
    const onCancel = mock(() => {});
    renderForm({ onCancel });
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onCancel).toHaveBeenCalled();
  });
});

describe("ItemForm — edit mode", () => {
  it("stale item: button order Cancel, then Delete / Still correct, Save last", () => {
    const { container } = renderEdit(makeItem({ notes: "Fixed rate" }), { isStale: true });
    const buttons = actionButtons(container);
    expect(buttons[0]?.textContent).toMatch(/cancel/i);
    const right = buttons.slice(1);
    expect(right.some((b) => /delete/i.test(b.textContent ?? ""))).toBe(true);
    expect(right.some((b) => /still correct/i.test(b.textContent ?? ""))).toBe(true);
    expect(buttons.at(-1)?.textContent).toMatch(/save/i);
  });

  it("fresh item: no Still correct, but Delete and Save", () => {
    renderEdit(makeItem({ id: "item-2", name: "Gym", lastReviewedAt: new Date("2026-01-01") }));
    expect(screen.queryByRole("button", { name: /still correct/i })).toBeNull();
    expect(screen.getByRole("button", { name: /delete/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^save$/i })).toBeTruthy();
  });
});

describe("ItemForm — amount validation & formatting", () => {
  it("blocks save and surfaces an error when amount is zero", () => {
    const onSave = mock(() => {});
    renderForm({ onSave });
    fillName();
    fireEvent.change(screen.getByPlaceholderText("0.00"), { target: { value: "0" } });
    clickSave();
    expect(screen.getByText(/Amount must be greater than 0/)).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("strips currency formatting from the amount before saving", () => {
    const onSave = mock((_data: { amount: number }) => {});
    renderForm({ onSave });
    fillName();
    const amount = screen.getByLabelText("Amount") as HTMLInputElement;
    fireEvent.change(amount, { target: { value: "£1,200" } });
    // On blur the field re-renders a formatted display value
    fireEvent.blur(amount);
    clickSave();
    expect(onSave.mock.calls[0]![0].amount).toBe(1200);
  });
});

describe("ItemForm — value-history period editor", () => {
  const itemWithPeriods = makeItem({
    id: "item-3",
    name: "Salary",
    amount: 4000,
    periods: [
      { id: "per-1", startDate: new Date("2024-01-01"), endDate: null, amount: 4000 },
      { id: "per-2", startDate: new Date("2099-01-01"), endDate: null, amount: 4500 },
    ],
  });

  it("renders existing periods with Current/Scheduled markers and Remove controls", () => {
    renderEdit(itemWithPeriods, { config: TIERS.income });
    expect(screen.getByText("Amount history")).toBeTruthy();
    expect(screen.getByText("Current")).toBeTruthy();
    expect(screen.getByText("Scheduled")).toBeTruthy();
    const removeButtons = screen.getAllByRole("button", { name: /Remove period from/ });
    expect(removeButtons.length).toBe(2);
    // mutateAsync is mocked to resolve; no throw means the handler path executed
    fireEvent.click(removeButtons[0]!);
  });

  function openAddPeriod() {
    renderEdit(itemWithPeriods);
    fireEvent.click(screen.getByRole("button", { name: "+ Add period" }));
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2027-04-01" } });
    fireEvent.change(screen.getByLabelText("New amount"), { target: { value: "5000" } });
    expect((screen.getByLabelText("New amount") as HTMLInputElement).value).toBe("5000");
  }

  it("lets a new period move the payment date", async () => {
    openAddPeriod();
    fireEvent.change(screen.getByLabelText("Payment date"), { target: { value: "2027-04-15" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(createPeriodMutate).toHaveBeenCalled());
    expect(createPeriodMutate.mock.calls[0]![0]).toEqual({
      startDate: new Date("2027-04-01"),
      amount: 5000,
      dueDate: new Date("2027-04-15"),
    });
  });

  it("an amount-only period does not pin a payment date", async () => {
    openAddPeriod();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(createPeriodMutate).toHaveBeenCalled());
    expect(createPeriodMutate.mock.calls[0]![0]).not.toHaveProperty("dueDate");
  });
});

describe("ItemForm — end date and expiry", () => {
  type P = { id: string; startDate: Date; endDate: Date | null };
  const renderPeriods = (periods: P[]) =>
    renderEdit(
      makeItem({
        id: "item-4",
        name: "Zopa",
        amount: 300,
        dueDate: null,
        periods: periods.map((p) => ({ ...p, amount: 300 })),
      }),
      { config: TIERS.discretionary }
    );
  const d = (iso: string) => new Date(iso);
  const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

  it("Expire now ends the latest period today", async () => {
    renderPeriods([{ id: "per-a", startDate: d("2024-01-01"), endDate: null }]);
    fireEvent.click(button("Expire now"));
    await waitFor(() => expect(updatePeriodMutate).toHaveBeenCalled());
    const call = updatePeriodMutate.mock.calls[0]![0];
    expect(call.id).toBe("per-a");
    expect(call.data.endDate).toEqual(new Date(todayISO()));
  });

  it("sets a chosen end date on the latest period", async () => {
    renderPeriods([
      { id: "per-a", startDate: d("2024-01-01"), endDate: d("2025-01-01") },
      { id: "per-b", startDate: d("2025-01-01"), endDate: null },
    ]);
    fireEvent.click(button("Set end date"));
    fireEvent.change(screen.getByLabelText("Ends on"), { target: { value: "2099-06-30" } });
    fireEvent.click(button("Set"));
    await waitFor(() => expect(updatePeriodMutate).toHaveBeenCalled());
    expect(updatePeriodMutate.mock.calls[0]![0]).toEqual({
      id: "per-b",
      data: { endDate: d("2099-06-30") },
    });
  });

  it("rejects an end date on or before the latest period's start", () => {
    renderPeriods([{ id: "per-a", startDate: d("2025-01-01"), endDate: null }]);
    fireEvent.click(button("Set end date"));
    fireEvent.change(screen.getByLabelText("Ends on"), { target: { value: "2025-01-01" } });
    expect(screen.getByText(/Must be after/)).toBeTruthy();
    expect(button("Set").disabled).toBe(true);
  });

  it("cannot expire today while the latest period is still scheduled", () => {
    renderPeriods([
      { id: "per-a", startDate: d("2024-01-01"), endDate: d("2099-01-01") },
      { id: "per-b", startDate: d("2099-01-01"), endDate: null },
    ]);
    expect(button("Expire now").disabled).toBe(true);
    expect(screen.getByText(/can only end after that date/)).toBeTruthy();
  });

  it("shows an ended item's end date and reactivates it", async () => {
    renderPeriods([{ id: "per-a", startDate: d("2024-01-01"), endDate: d("2025-06-01") }]);
    expect(screen.getByText(/ended 1 Jun 2025/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Expire now" })).toBeNull();
    fireEvent.click(button("Reactivate"));
    await waitFor(() => expect(updatePeriodMutate).toHaveBeenCalled());
    expect(updatePeriodMutate.mock.calls[0]![0]).toEqual({ id: "per-a", data: { endDate: null } });
  });
});

describe("ItemForm — accessible names", () => {
  it("names every field by its visible label", () => {
    renderForm();
    // Required-field asterisks are hidden from the name; the field says required.
    const name = screen.getByRole("textbox", { name: "Name" });
    const amount = screen.getByRole("textbox", { name: "Amount" });
    for (const field of [name, amount]) expect(field.getAttribute("aria-required")).toBe("true");
    for (const box of ["Frequency", "Category", "Assigned to"]) {
      expect(screen.getByRole("combobox", { name: box })).toBeTruthy();
    }
    expect(screen.getByRole("textbox", { name: "Notes" })).toBeTruthy();
    // A date input has no implicit role; its label is still associated.
    const date = screen.getByLabelText("First payment") as HTMLInputElement;
    expect(date.type).toBe("date");
    // Names come from the visible labels, not from aria-label overrides.
    for (const field of [name, amount, date]) expect(field.hasAttribute("aria-label")).toBe(false);
  });

  it("names the linked-account picker by its visible label for the Savings subcategory", () => {
    renderForm({
      config: TIERS.discretionary,
      subcategories: [{ id: "sub-savings", name: "Savings" }],
      initialSubcategoryId: "sub-savings",
    });
    expect(screen.getByRole("combobox", { name: "Link to account" })).toBeTruthy();
  });
});
