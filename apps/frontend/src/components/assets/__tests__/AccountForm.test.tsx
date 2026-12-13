import { describe, it, expect, mock } from "bun:test";
import { screen, fireEvent } from "@testing-library/react";
import { AccountForm } from "../AccountForm";
import { renderWithProviders } from "@/test/helpers/render";

type Props = React.ComponentProps<typeof AccountForm>;

function renderForm(overrides: Partial<Props> = {}) {
  const onSave = mock((_payload: unknown) => {});
  renderWithProviders(
    <AccountForm
      mode="add"
      type="Savings"
      onSave={onSave}
      onCancel={mock(() => {})}
      {...overrides}
    />
  );
  return onSave;
}

const setName = (value: string) =>
  fireEvent.change(screen.getByLabelText(/Name/i), { target: { value } });
const save = () => fireEvent.click(screen.getByRole("button", { name: /Save/i }));

describe("AccountForm — ISA fields", () => {
  it.each([
    ["Current", false],
    ["Savings", true],
  ] as const)("Is ISA toggle for %s type is shown: %p", (type, shown) => {
    renderForm({ type });
    expect(screen.queryByLabelText(/Is ISA/i) !== null).toBe(shown);
  });

  it("blocks save when Is ISA is on but no member is assigned", () => {
    const onSave = renderForm();
    setName("Cash ISA");
    fireEvent.click(screen.getByLabelText(/Is ISA/i));
    save();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/must be assigned to a member/i)).toBeInTheDocument();
  });

  it("blocks save for a Pension with no member assigned", () => {
    const onSave = renderForm({ type: "Pension" });
    setName("Vanguard SIPP");
    save();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/pension.*assigned to a member/i)).toBeInTheDocument();
  });

  it.each([
    ["a Pension when a member is assigned", { type: "Pension", initialMemberId: "m1" }],
    ["non-Pension types with no member", { type: "Current" }],
  ] as const)("allows save for %s", (_label, overrides) => {
    const onSave = renderForm(overrides);
    setName("Account");
    save();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ memberId: overrides.type === "Pension" ? "m1" : null })
    );
  });

  it("surfaces a gentle prompt when editing an unassigned Pension", () => {
    renderForm({ mode: "edit", type: "Pension", initialName: "Old SIPP", initialMemberId: null });
    expect(screen.getByText(/belongs to a single person/i)).toBeInTheDocument();
  });

  it("includes isISA and isaYearContribution in onSave payload", () => {
    // initialMemberId pre-seeds the select — happy-dom won't persist a change to a value
    // that isn't in the <option> list.
    const onSave = renderForm({ initialMemberId: "m1" });
    setName("Cash ISA");
    fireEvent.click(screen.getByLabelText(/Is ISA/i));
    fireEvent.change(screen.getByLabelText(/ISA contribution this tax year/i), {
      target: { value: "5000" },
    });
    save();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ isISA: true, isaYearContribution: 5000 })
    );
  });
});

describe("AccountForm — current value in edit mode", () => {
  it("pre-fills and sends currentValue only when changed", () => {
    const onSave = renderForm({
      mode: "edit",
      initialName: "Rainy day",
      initialCurrentValue: 5000,
    });
    expect(screen.getByLabelText("Current value")).toHaveValue("£5,000");
    save();
    expect(onSave.mock.calls[0]![0]).not.toHaveProperty("currentValue");

    fireEvent.change(screen.getByLabelText("Current value"), { target: { value: "5200" } });
    save();
    expect(onSave.mock.calls[1]![0]).toMatchObject({ currentValue: 5200 });
  });
});

describe("AccountForm — validation", () => {
  it("shows every field error at once and clears one when its field is edited", () => {
    const onSave = renderForm();
    setName("Easy Access");
    fireEvent.change(screen.getByLabelText("Growth rate override"), { target: { value: "150" } });
    fireEvent.change(screen.getByLabelText("Monthly contribution limit"), {
      target: { value: "-1" },
    });
    save();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("Must be between 0 and 100")).toBeInTheDocument();
    expect(screen.getByText("Must be a non-negative number")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Growth rate override"), { target: { value: "4" } });
    expect(screen.queryByText("Must be between 0 and 100")).toBeNull();
    expect(screen.getByText("Must be a non-negative number")).toBeInTheDocument();
  });
});
