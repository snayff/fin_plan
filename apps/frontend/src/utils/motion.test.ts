import { describe, it, expect } from "bun:test";
import { collapseVariants } from "./motion";

type Timing = { duration?: number; delay?: number };
type Step = { height: unknown; opacity: number; transition: { height: Timing; opacity: Timing } };

function steps(reduced: boolean) {
  const v = collapseVariants(reduced) as unknown as { animate: Step; exit: Step };
  return { enter: v.animate, exit: v.exit };
}

describe("collapseVariants (UI-008)", () => {
  it("animates height and opacity together with full motion", () => {
    const { enter, exit } = steps(false);
    expect(enter.height).toBe("auto");
    expect(enter.transition.height.duration).toBe(0.2);
    expect(enter.transition.opacity.duration).toBe(0.2);
    expect(exit.transition.height.duration).toBe(0.2);
    expect(exit.transition.height.delay ?? 0).toBe(0);
  });

  it("under reduced motion the height jumps on entry and the opacity still fades", () => {
    const { enter } = steps(true);
    expect(enter.height).toBe("auto");
    expect(enter.transition.height.duration).toBe(0);
    expect(enter.transition.height.delay ?? 0).toBe(0);
    expect(enter.transition.opacity.duration).toBe(0.2);
  });

  it("under reduced motion the exit fades first, then the height jumps", () => {
    const { exit } = steps(true);
    expect(exit.opacity).toBe(0);
    expect(exit.transition.opacity.duration).toBe(0.2);
    expect(exit.transition.height.duration).toBe(0);
    expect(exit.transition.height.delay).toBe(exit.transition.opacity.duration);
  });
});
