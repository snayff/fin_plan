import { describe, it, expect } from "bun:test";
import { render } from "@testing-library/react";
import ValueSparkline from "./ValueSparkline";
import { buildChartData } from "./buildValueChartData";

const period = (id: string, start: string, end: string | null, amount: number) => ({
  id,
  startDate: new Date(start),
  endDate: end ? new Date(end) : null,
  amount,
});

describe("ValueSparkline", () => {
  it.each([
    [
      "multiple periods",
      [period("p1", "2020-01-01", "2023-01-01", 7), period("p2", "2023-01-01", null, 9)],
    ],
    ["a single period", [period("p1", "2020-01-01", null, 7)]],
  ])("renders the Amount history label with %s", (_label, periods) => {
    const { getByText } = render(
      <ValueSparkline periods={periods} color="text-tier-committed" now={new Date("2026-04-04")} />
    );
    expect(getByText("Amount history")).toBeTruthy();
  });

  it("does not extend to now when the last period is scheduled in the future", () => {
    // Current period ends where a scheduled future period begins (typical
    // backend shape after adding a future-dated period).
    const data = buildChartData(
      [period("p1", "2026-04-20", "2026-05-01", 120), period("p2", "2026-05-01", null, 140)],
      new Date("2026-04-20")
    );
    // Must stop at the scheduled period's startDate — no spurious trailing point
    // dated `now`, so dates stay monotonically non-decreasing.
    expect(data).toEqual([
      { date: "2026-04-20", value: 120 },
      { date: "2026-05-01", value: 120 },
      { date: "2026-05-01", value: 140 },
    ]);
  });

  it("still extends the last period to now when it is already active", () => {
    const data = buildChartData([period("p1", "2026-01-01", null, 100)], new Date("2026-04-20"));
    expect(data).toEqual([
      { date: "2026-01-01", value: 100 },
      { date: "2026-04-20", value: 100 },
    ]);
  });
});
