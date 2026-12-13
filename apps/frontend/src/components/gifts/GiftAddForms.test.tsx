import { describe, it, expect, mock } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { AddGiftEventForm, AddGiftPersonForm } from "./GiftAddForms";

describe("AddGiftPersonForm", () => {
  it("submits the trimmed name on Enter", () => {
    const onSubmit = mock((_name: string) => {});
    render(<AddGiftPersonForm existingNames={[]} onSubmit={onSubmit} onCancel={() => {}} />);
    const input = screen.getByLabelText("Person name");
    fireEvent.change(input, { target: { value: "  Sam  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledWith("Sam");
  });

  it("rejects a duplicate name case-insensitively and clears the error on edit", () => {
    const onSubmit = mock((_name: string) => {});
    render(<AddGiftPersonForm existingNames={["Mum"]} onSubmit={onSubmit} onCancel={() => {}} />);
    const input = screen.getByLabelText("Person name");
    fireEvent.change(input, { target: { value: "mum" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("A person with that name already exists")).toBeTruthy();
    fireEvent.change(input, { target: { value: "mum2" } });
    expect(screen.queryByText("A person with that name already exists")).toBeNull();
  });

  it("cancels on Escape", () => {
    const onCancel = mock(() => {});
    render(<AddGiftPersonForm existingNames={[]} onSubmit={() => {}} onCancel={onCancel} />);
    fireEvent.keyDown(screen.getByLabelText("Person name"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe("AddGiftEventForm", () => {
  it("keeps Save disabled until a name is entered, then submits a personal-date event", () => {
    const onSubmit = mock((_e: unknown) => {});
    render(<AddGiftEventForm onSubmit={onSubmit} onCancel={() => {}} />);
    const save = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Event name"), { target: { value: " Anniversary " } });
    fireEvent.click(save);
    expect(onSubmit).toHaveBeenCalledWith({ name: "Anniversary", dateType: "personal" });
  });

  it("cancels on Escape from the name field", () => {
    const onCancel = mock(() => {});
    render(<AddGiftEventForm onSubmit={() => {}} onCancel={onCancel} />);
    fireEvent.keyDown(screen.getByLabelText("Event name"), { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
