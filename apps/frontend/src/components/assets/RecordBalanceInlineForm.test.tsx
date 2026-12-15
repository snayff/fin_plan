import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { RecordBalanceInlineForm } from "./RecordBalanceInlineForm";
import { todayISO } from "@/utils/dates";

function renderForm() {
  const onSave = mock(() => {});
  const onCancel = mock(() => {});
  render(<RecordBalanceInlineForm onSave={onSave} onCancel={onCancel} />);
  return { onSave, onCancel };
}

function fill(fields: Record<string, string>) {
  for (const [label, value] of Object.entries(fields)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
}

describe("RecordBalanceInlineForm", () => {
  it.each([
    ["a missing value", {}, "Value must be 0 or more"],
    ["a negative balance", { "Balance value": "-5" }, "Value must be 0 or more"],
    [
      "a future date",
      { "Balance value": "10", "Balance date": "2999-01-01" },
      "Date cannot be in the future",
    ],
  ])("rejects %s", (_label, fields, error) => {
    const { onSave } = renderForm();
    fill(fields);
    expect(screen.getByText(error)).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it.each([
    ["a zero balance", { "Balance value": "0" }, 0, null],
    ["a valid balance, defaulting an empty note to null", { "Balance value": "1500" }, 1500, null],
    ["a trimmed note", { "Balance value": "200", Note: "  year end  " }, 200, "year end"],
  ])("saves %s", (_label, fields, value, note) => {
    const { onSave } = renderForm();
    fill(fields);
    expect(onSave).toHaveBeenCalledWith({ value, date: todayISO(), note });
  });

  it("invokes onCancel from the cancel button", () => {
    const { onCancel } = renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("shows a saving state and disables the save button", () => {
    render(<RecordBalanceInlineForm isSaving onSave={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
  });
});
