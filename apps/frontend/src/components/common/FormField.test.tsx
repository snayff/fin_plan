import { describe, it, expect, mock } from "bun:test";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createQueryClient } from "@/lib/queryClient";
import { useCurrencyInput, useFieldErrors } from "@/hooks/useFormFields";
import { FormActions, FormField } from "./FormField";
import { parseCurrency } from "./formStyles";

describe("FormField", () => {
  it("ties the label to the input and hides the required asterisk from assistive tech", () => {
    render(
      <FormField label="Name" required htmlFor="f-name">
        <input id="f-name" aria-labelledby="f-name-label" />
      </FormField>
    );
    expect(screen.getByLabelText("Name")).toBeTruthy();
    expect(screen.getByText("*").getAttribute("aria-hidden")).toBe("true");
  });

  it("shows the hint until there is an error, then the error instead", () => {
    const { rerender } = render(
      <FormField label="Rate" hint={<p>Leave blank</p>}>
        <input aria-label="Rate" />
      </FormField>
    );
    expect(screen.getByText("Leave blank")).toBeTruthy();
    rerender(
      <FormField label="Rate" hint={<p>Leave blank</p>} error="Must be between 0 and 100">
        <input aria-label="Rate" />
      </FormField>
    );
    expect(screen.queryByText("Leave blank")).toBeNull();
    expect(screen.getByText("Must be between 0 and 100")).toBeTruthy();
  });
});

describe("FormActions", () => {
  it("shows only Cancel and Save by default and wires their handlers", () => {
    const onCancel = mock(() => {});
    const onSave = mock(() => {});
    render(<FormActions onCancel={onCancel} onSave={onSave} />);
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Cancel", "Save"]);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("orders Cancel · Delete · Still correct · Save and honours disabled states", () => {
    render(
      <FormActions
        onCancel={() => {}}
        onDelete={() => {}}
        onConfirm={() => {}}
        confirmDisabled
        onSave={() => {}}
        saveDisabled
        saveLabel="Saving…"
      />
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual([
      "Cancel",
      "Delete",
      "Still correct ✓",
      "Saving…",
    ]);
    expect((buttons[2] as HTMLButtonElement).disabled).toBe(true);
    expect((buttons[3] as HTMLButtonElement).disabled).toBe(true);
  });

  it("hides Save when no save handler is given", () => {
    render(<FormActions onCancel={() => {}} />);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });
});

describe("formStyles", () => {
  it("parses typed amounts with £, commas and spaces, and NaN for junk", () => {
    expect(parseCurrency("£1,234.50")).toBe(1234.5);
    expect(parseCurrency(" 12 ")).toBe(12);
    expect(parseCurrency("abc")).toBeNaN();
  });
});

describe("useFieldErrors", () => {
  it("reports errors, says whether the form may save, and clears one field", () => {
    const { result } = renderHook(() => useFieldErrors<"name" | "value">());
    let ok = true;
    act(() => {
      ok = result.current.report({ name: "Name is required", value: "Too small" });
    });
    expect(ok).toBe(false);
    act(() => result.current.clearError("name"));
    expect(result.current.errors).toEqual({ name: undefined, value: "Too small" });
    act(() => {
      ok = result.current.report({ name: undefined });
    });
    expect(ok).toBe(true);
  });
});

describe("useCurrencyInput", () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={createQueryClient()}>{children}</QueryClientProvider>
  );

  it("shows the raw value while focused and the formatted value after blur", () => {
    const { result } = renderHook(() => useCurrencyInput("1234"), { wrapper });
    expect(result.current.inputProps.value).toBe("£1,234");
    act(() => result.current.inputProps.onFocus());
    expect(result.current.inputProps.value).toBe("1234");
    act(() => result.current.inputProps.onBlur());
    expect(result.current.inputProps.value).toBe("£1,234");
  });

  it("leaves an unparseable or empty value as typed", () => {
    const { result } = renderHook(() => useCurrencyInput(), { wrapper });
    expect(result.current.inputProps.value).toBe("");
    act(() => result.current.setRaw("abc"));
    expect(result.current.inputProps.value).toBe("abc");
  });
});
