import { describe, it, expect } from "bun:test";
import { renderHook } from "@testing-library/react";
import { useRetained } from "./useRetained";

describe("useRetained", () => {
  it("returns the current value while there is one", () => {
    const { result, rerender } = renderHook(({ v }) => useRetained(v), {
      initialProps: { v: "Rent" as string | undefined },
    });
    expect(result.current).toBe("Rent");
    rerender({ v: "Internet" });
    expect(result.current).toBe("Internet");
  });

  it("keeps the last value once the current one goes away", () => {
    // A confirm dialog fading out after its item was deleted keeps the item's name.
    const { result, rerender } = renderHook(({ v }) => useRetained(v), {
      initialProps: { v: "Rent" as string | undefined },
    });
    rerender({ v: undefined });
    expect(result.current).toBe("Rent");
  });

  it("is undefined until a value has been seen", () => {
    const { result } = renderHook(() => useRetained<string>(undefined));
    expect(result.current).toBeUndefined();
  });
});
