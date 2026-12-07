import { afterEach, describe, expect, it } from "bun:test";
import { renderHook, act } from "@testing-library/react";
import { useAnimatedValue } from "./useAnimatedValue";

// useAnimatedValue interpolates from the current displayed value toward `target`
// with a snappy ease-out over ~550ms via requestAnimationFrame. It short-circuits
// to the target instantly when prefers-reduced-motion is set, or when the delta
// is below a rounding threshold. The tests replace requestAnimationFrame and
// performance.now with a manual frame clock, so every frame is driven by the
// test and no real time passes.

/**
 * Force `prefers-reduced-motion` to a fixed value by stubbing window.matchMedia.
 * Returns a restore fn.
 */
function stubReducedMotion(matches: boolean): () => void {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) =>
    ({
      matches,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
}

interface FrameClock {
  /** Advance the clock by `ms` and run the frame callbacks that were waiting. */
  frame(ms: number): void;
  /** Run frames of `step` ms until `totalMs` has passed. */
  run(totalMs: number, step?: number): void;
  restore(): void;
}

function installFrameClock(): FrameClock {
  let now = 0;
  let nextId = 0;
  const waiting = new Map<number, FrameRequestCallback>();
  const originalRaf = globalThis.requestAnimationFrame;
  const originalCaf = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = (cb: FrameRequestCallback) => {
    nextId += 1;
    waiting.set(nextId, cb);
    return nextId;
  };
  globalThis.cancelAnimationFrame = (id: number) => {
    waiting.delete(id);
  };
  const originalNow = Object.getOwnPropertyDescriptor(performance, "now");
  Object.defineProperty(performance, "now", { value: () => now, configurable: true });

  const clock: FrameClock = {
    frame(ms) {
      now += ms;
      const due = [...waiting.values()];
      waiting.clear();
      act(() => {
        for (const cb of due) cb(now);
      });
    },
    run(totalMs, step = 50) {
      for (let elapsed = 0; elapsed < totalMs; elapsed += step) clock.frame(step);
    },
    restore() {
      globalThis.requestAnimationFrame = originalRaf;
      globalThis.cancelAnimationFrame = originalCaf;
      if (originalNow) Object.defineProperty(performance, "now", originalNow);
      else delete (performance as { now?: unknown }).now;
    },
  };
  return clock;
}

describe("useAnimatedValue", () => {
  let restore: (() => void) | null = null;
  let clock: FrameClock | null = null;

  afterEach(() => {
    restore?.();
    restore = null;
    clock?.restore();
    clock = null;
  });

  it("jumps straight to the target when prefers-reduced-motion is set", () => {
    restore = stubReducedMotion(true);
    const { result } = renderHook(() => useAnimatedValue(1000));
    expect(result.current).toBe(1000);
  });

  it("updates instantly to the new target on target change under reduced motion", () => {
    restore = stubReducedMotion(true);
    const { result, rerender } = renderHook(({ t }) => useAnimatedValue(t), {
      initialProps: { t: 500 },
    });
    expect(result.current).toBe(500);
    rerender({ t: 2500 });
    expect(result.current).toBe(2500);
  });

  it("no-ops to target when the delta is below the integer threshold (<1)", () => {
    // Display starts at 0; target 0.4 is below the integer threshold of 1, so it
    // snaps straight to the target without animating.
    restore = stubReducedMotion(false);
    const { result } = renderHook(() => useAnimatedValue(0.4, 0));
    expect(result.current).toBe(0.4);
  });

  it("animates toward and eventually reaches a distant target", () => {
    restore = stubReducedMotion(false);
    clock = installFrameClock();
    const { result } = renderHook(() => useAnimatedValue(1000));

    // The ease-out reaches the exact target when progress completes (550ms).
    clock.run(300);
    expect(result.current).toBeLessThan(1000);
    clock.run(300);
    expect(result.current).toBe(1000);
  });

  it("interpolates through intermediate values before settling (does not snap)", () => {
    restore = stubReducedMotion(false);
    clock = installFrameClock();
    const seen: number[] = [];
    const { result } = renderHook(() => useAnimatedValue(1_000_000));

    // Sample a few frames early; each should be strictly between 0 and the
    // target, and rising, proving genuine interpolation rather than a jump.
    for (let i = 0; i < 3; i++) {
      clock.frame(30);
      seen.push(result.current);
    }
    expect(seen.every((v) => v > 0 && v < 1_000_000)).toBe(true);
    expect(seen[0]! < seen[1]! && seen[1]! < seen[2]!).toBe(true);

    clock.run(600);
    expect(result.current).toBe(1_000_000);
  });

  it("respects decimalPlaces rounding on the final value", () => {
    restore = stubReducedMotion(false);
    clock = installFrameClock();
    const { result } = renderHook(() => useAnimatedValue(12.34, 2));
    clock.run(600);
    expect(result.current).toBe(12.34);
  });

  it("animates to a new target when the target prop changes mid-life", () => {
    restore = stubReducedMotion(false);
    clock = installFrameClock();
    const { result, rerender } = renderHook(({ t }) => useAnimatedValue(t), {
      initialProps: { t: 100 },
    });
    clock.run(600);
    expect(result.current).toBe(100);

    rerender({ t: 5000 });
    clock.frame(50);
    expect(result.current).toBeGreaterThan(100);
    expect(result.current).toBeLessThan(5000);
    clock.run(600);
    expect(result.current).toBe(5000);
  });
});
