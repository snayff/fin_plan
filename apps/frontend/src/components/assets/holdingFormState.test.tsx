import { describe, it, expect } from "bun:test";
import { act, renderHook } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createQueryClient } from "@/lib/queryClient";
import { useHoldingValue, usePlannedDisposal } from "./holdingFormState";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={createQueryClient()}>{children}</QueryClientProvider>
);

describe("usePlannedDisposal", () => {
  it("rejects a proceeds account without a date, and clears the error on edit", () => {
    const { result } = renderHook(() => usePlannedDisposal(null, null));
    act(() => result.current.toggle());
    act(() => result.current.setAccountId("acc-1"));
    let valid = true;
    act(() => {
      valid = result.current.validate();
    });
    expect(valid).toBe(false);
    expect(result.current.error).toBe("Set a disposal date, or clear the proceeds account.");
    act(() => result.current.setDate("2030-01-01"));
    expect(result.current.error).toBeNull();
    act(() => {
      valid = result.current.validate();
    });
    expect(valid).toBe(true);
    expect(result.current.values).toEqual({
      disposedAt: "2030-01-01",
      disposalAccountId: "acc-1",
    });
  });
});

describe("useHoldingValue", () => {
  it("adding: requires a positive opening value and a date that is not in the future", () => {
    const { result } = renderHook(() => useHoldingValue("add", null), { wrapper });
    act(() => result.current.value.setRaw("0"));
    expect(result.current.validate().errors.value).toBe("Value must be greater than 0");

    act(() => {
      result.current.value.setRaw("£1,500");
      result.current.setDate("2999-01-01");
    });
    expect(result.current.validate().errors).toEqual({ date: "Date cannot be in the future" });

    act(() => result.current.setDate("2020-01-01"));
    expect(result.current.validate()).toEqual({
      errors: {},
      values: { initialValue: 1500, initialValueDate: "2020-01-01" },
    });
  });

  it("adding: a blank value is optional and records nothing", () => {
    const { result } = renderHook(() => useHoldingValue("add", null), { wrapper });
    expect(result.current.validate()).toEqual({ errors: {}, values: {} });
  });
});
