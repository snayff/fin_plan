import { describe, it, expect } from "bun:test";
import { createQueryClient } from "@/lib/queryClient";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { SummarySparkline } from "./SummarySparkline";
import {
  nearestIndex,
  sparklineAreaPath,
  sparklineLinePath,
  sparklinePoints,
} from "./sparklinePath";

function renderSparkline(ui: React.ReactElement) {
  const client = createQueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("sparklinePath", () => {
  it("spreads points evenly and leaves headroom above and below", () => {
    const pts = sparklinePoints([0, 100], 100, 40);
    expect(pts.map((p) => p.x)).toEqual([0, 100]);
    // Range 100: yMin = -10, yMax = 115, so 0 sits 10/125 above the bottom.
    expect(pts[0]!.y).toBeCloseTo((115 / 125) * 40);
    expect(pts[1]!.y).toBeCloseTo((15 / 125) * 40);
  });

  it("draws a flat series across the middle", () => {
    const pts = sparklinePoints([5, 5, 5], 100, 40);
    expect(pts.every((p) => p.y === 20)).toBe(true);
  });

  it("never overshoots between points (monotone curve)", () => {
    const pts = sparklinePoints([0, 10, 10, 0], 100, 40);
    const d = sparklineLinePath(pts);
    const ys = [...d.matchAll(/-?\d+(?:\.\d+)?,(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
    const top = Math.min(...pts.map((p) => p.y));
    const bottom = Math.max(...pts.map((p) => p.y));
    // Control points of a monotone cubic stay inside the data's y-range.
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(top - 1e-9);
    expect(Math.max(...ys)).toBeLessThanOrEqual(bottom + 1e-9);
  });

  it("closes the area along the bottom edge", () => {
    const pts = sparklinePoints([1, 2, 3], 100, 40);
    expect(sparklineAreaPath(pts, 40)).toMatch(/L100,40L0,40Z$/);
    expect(sparklineLinePath([])).toBe("");
  });

  it("maps a horizontal fraction to the nearest point", () => {
    expect(nearestIndex(0, 5)).toBe(0);
    expect(nearestIndex(0.49, 5)).toBe(2);
    expect(nearestIndex(1.2, 5)).toBe(4);
    expect(nearestIndex(0.5, 1)).toBe(0);
  });
});

describe("SummarySparkline", () => {
  const data = [
    { date: "2026-01-01", value: 100 },
    { date: "2026-02-01", value: 150 },
    { date: "2026-03-01", value: 125 },
  ];

  it("draws an SVG line without a chart library", () => {
    const { container } = renderSparkline(
      <SummarySparkline data={data} color="hsl(var(--tier-income))" />
    );
    const paths = container.querySelectorAll("svg path");
    expect(paths.length).toBe(2);
    expect(paths[1]!.getAttribute("stroke")).toBe("hsl(var(--tier-income))");
  });

  it("falls back to a flat line at the current value with fewer than two points", () => {
    const { container } = renderSparkline(
      <SummarySparkline data={[]} color="hsl(var(--tier-income))" currentValue={42} />
    );
    expect(container.querySelectorAll("svg path")[1]!.getAttribute("d")).toBe(
      "M0,20C33.33,20 66.67,20 100,20"
    );
  });

  it("shows the hovered point's date and value, and hides it on leave", () => {
    renderSparkline(<SummarySparkline data={data} color="hsl(var(--tier-income))" />);
    const area = screen.getByTestId("summary-sparkline");
    area.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 200, height: 40, right: 200, bottom: 40, x: 0, y: 0 }) as DOMRect;

    fireEvent.pointerMove(area, { clientX: 100 });
    expect(screen.getByText("Feb 2026")).toBeTruthy();
    expect(screen.getByText(/150/)).toBeTruthy();

    fireEvent.pointerLeave(area);
    expect(screen.queryByText("Feb 2026")).toBeNull();
  });
});
