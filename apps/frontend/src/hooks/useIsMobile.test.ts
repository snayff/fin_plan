import { afterEach, describe, expect, test } from "bun:test";
import { renderHook, act } from "@testing-library/react";
import { useIsMobile } from "./useIsMobile";

type MqlListener = (e: MediaQueryListEvent) => void;

function installMatchMedia(initialMatches: boolean): {
  fire: (matches: boolean) => void;
  restore: () => void;
} {
  const original = window.matchMedia;
  let currentMatches = initialMatches;
  const listeners = new Set<MqlListener>();

  window.matchMedia = (query: string): MediaQueryList => {
    return {
      matches: currentMatches,
      media: query,
      addEventListener: (_event: string, listener: MqlListener) => listeners.add(listener),
      removeEventListener: (_event: string, listener: MqlListener) => listeners.delete(listener),
    } as unknown as MediaQueryList;
  };

  return {
    fire: (matches: boolean) => {
      currentMatches = matches;
      listeners.forEach((listener) => {
        listener({ matches } as MediaQueryListEvent);
      });
    },
    restore: () => {
      window.matchMedia = original;
    },
  };
}

describe("useIsMobile", () => {
  let mq: ReturnType<typeof installMatchMedia> | null = null;

  afterEach(() => {
    mq?.restore();
    mq = null;
  });

  test.each([true, false])(
    "returns %p when the (max-width: 1023px) query matches = %p",
    (matches) => {
      mq = installMatchMedia(matches);
      expect(renderHook(() => useIsMobile()).result.current).toBe(matches);
    }
  );

  test("updates when the media query result changes", () => {
    mq = installMatchMedia(false);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);

    act(() => mq!.fire(true));
    expect(result.current).toBe(true);

    act(() => mq!.fire(false));
    expect(result.current).toBe(false);
  });
});
