import { describe, it, expect } from "bun:test";
import { render } from "@testing-library/react";
import { MotionConfig, motion } from "framer-motion";
import { collapseVariants } from "./motion";

// UI-008: under reduced motion, opacity still fades while movement, scale and
// height jump to their end state. `reducedMotion="always"` stands in for the
// user's OS setting, which the app reads with `reducedMotion="user"`.

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DURATION = 0.4;

function midway(el: HTMLElement) {
  return { opacity: Number(el.style.opacity), transform: el.style.transform };
}

function Slide({ reduce }: { reduce: boolean }) {
  return (
    <MotionConfig reducedMotion={reduce ? "always" : "never"}>
      <motion.div
        data-testid="slide"
        initial={{ opacity: 0, x: 24, scale: 0.95 }}
        animate={{ opacity: 1, x: 0, scale: 1 }}
        transition={{ duration: DURATION, ease: "linear" }}
      />
    </MotionConfig>
  );
}

function Collapse({ reduce }: { reduce: boolean }) {
  return (
    <MotionConfig reducedMotion={reduce ? "always" : "never"}>
      <motion.div
        data-testid="collapse"
        variants={collapseVariants(reduce)}
        initial="initial"
        animate="animate"
      >
        content
      </motion.div>
    </MotionConfig>
  );
}

describe("reduced motion behaviour (UI-008)", () => {
  it("with full motion, a slide is still moving partway through", async () => {
    const { getByTestId } = render(<Slide reduce={false} />);
    await wait(80);
    const { opacity, transform } = midway(getByTestId("slide"));
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThan(1);
    expect(transform).not.toBe("none");
    expect(transform).not.toBe("");
  });

  it("under reduced motion, the opacity still fades but the movement has already jumped", async () => {
    const { getByTestId } = render(<Slide reduce />);
    await wait(80);
    const { opacity, transform } = midway(getByTestId("slide"));
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThan(1);
    expect(["none", ""]).toContain(transform);
  });

  // happy-dom has no layout, so `height: auto` cannot be watched animating here;
  // the height timings are covered in motion.test.ts.
  it("under reduced motion, a collapse still fades in", async () => {
    const { getByTestId } = render(<Collapse reduce />);
    await wait(60);
    const opacity = Number(getByTestId("collapse").style.opacity);
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThan(1);
  });
});
