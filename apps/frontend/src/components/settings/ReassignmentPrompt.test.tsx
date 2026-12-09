import { describe, it, expect, mock } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { ReassignmentPrompt } from "./ReassignmentPrompt";
import { countLabel } from "@/utils/format";

const baseProps = {
  isOpen: true,
  message: (
    <>
      <strong>Utilities</strong> has {countLabel(3, "item")}. Choose where to move them.
    </>
  ),
  pickerLabel: "Select destination...",
  destinations: [
    { id: "sub-1", name: "Housing" },
    { id: "sub-other", name: "Other" },
  ],
  onConfirm: () => {},
  onCancel: () => {},
};

describe("ReassignmentPrompt", () => {
  it("shows the caller's message", () => {
    render(<ReassignmentPrompt {...baseProps} />);
    expect(screen.getByText("Utilities")).toBeTruthy();
    expect(screen.getByText(/3 items/)).toBeTruthy();
  });

  it("names the destination picker", () => {
    render(<ReassignmentPrompt {...baseProps} />);
    expect(screen.getByRole("combobox", { name: "Select destination..." })).toBeTruthy();
  });

  it("disables the confirm action until a destination is chosen", () => {
    render(<ReassignmentPrompt {...baseProps} confirmText="Reassign & delete" />);
    const confirm = screen.getByRole("button", { name: /Reassign & delete/i }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
  });

  it("calls onCancel from the cancel button", () => {
    const onCancel = mock(() => {});
    render(<ReassignmentPrompt {...baseProps} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole("button", { name: /Cancel/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("renders nothing when closed", () => {
    render(<ReassignmentPrompt {...baseProps} isOpen={false} />);
    expect(screen.queryByText("Reassign items")).toBeNull();
  });
});

describe("countLabel", () => {
  it("pluralises", () => {
    expect(countLabel(1, "item")).toBe("1 item");
    expect(countLabel(3, "assigned item")).toBe("3 assigned items");
  });
});
