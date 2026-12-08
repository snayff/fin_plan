/**
 * Path geometry for the hand-rolled sparkline (no chart library).
 *
 * Points are spread evenly across `width` by index and scaled into `height`
 * with the top 15% and bottom 10% of the value range left as headroom. The
 * line is a monotone cubic (Fritsch–Carlson, the same curve as d3's
 * `curveMonotoneX`), so it never overshoots between two points.
 */

export interface SparkPoint {
  x: number;
  y: number;
}

/** Scale values to evenly spaced points inside a `width` × `height` box. */
export function sparklinePoints(values: number[], width: number, height: number): SparkPoint[] {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min;
  const yMin = min - range * 0.1;
  const yMax = max + range * 0.15;
  const span = yMax - yMin;
  const step = values.length > 1 ? width / (values.length - 1) : 0;

  return values.map((value, i) => ({
    x: i * step,
    // A flat series has no range: draw it across the middle.
    y: span === 0 ? height / 2 : ((yMax - value) / span) * height,
  }));
}

function sign(n: number): number {
  return n < 0 ? -1 : 1;
}

/** Tangent at each point for a monotone cubic through `points`. */
function monotoneTangents(points: SparkPoint[]): number[] {
  const n = points.length;
  const secants: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dx = b.x - a.x;
    secants.push(dx === 0 ? 0 : (b.y - a.y) / dx);
  }

  const tangents = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const h0 = points[i]!.x - points[i - 1]!.x;
    const h1 = points[i + 1]!.x - points[i]!.x;
    const s0 = secants[i - 1]!;
    const s1 = secants[i]!;
    const p = h0 + h1 === 0 ? 0 : (s0 * h1 + s1 * h0) / (h0 + h1);
    tangents[i] =
      (sign(s0) + sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0;
  }
  // End tangents: the one-sided three-point estimate d3 uses.
  if (n > 2) {
    tangents[0] = (3 * secants[0]! - tangents[1]!) / 2;
    tangents[n - 1] = (3 * secants[n - 2]! - tangents[n - 2]!) / 2;
  } else if (n === 2) {
    tangents[0] = secants[0]!;
    tangents[1] = secants[0]!;
  }
  return tangents;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/** SVG path data for the line through `points`. */
export function sparklineLinePath(points: SparkPoint[]): string {
  const first = points[0];
  if (!first) return "";
  const tangents = monotoneTangents(points);
  let d = `M${fmt(first.x)},${fmt(first.y)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dx = (b.x - a.x) / 3;
    d +=
      `C${fmt(a.x + dx)},${fmt(a.y + dx * tangents[i]!)}` +
      ` ${fmt(b.x - dx)},${fmt(b.y - dx * tangents[i + 1]!)}` +
      ` ${fmt(b.x)},${fmt(b.y)}`;
  }
  return d;
}

/** SVG path data for the filled area under the line, closed along `height`. */
export function sparklineAreaPath(points: SparkPoint[], height: number): string {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return "";
  return `${sparklineLinePath(points)}L${fmt(last.x)},${height}L${fmt(first.x)},${height}Z`;
}

/** Index of the point nearest a horizontal position given as a 0–1 fraction. */
export function nearestIndex(fraction: number, count: number): number {
  if (count <= 1) return 0;
  const clamped = Math.min(1, Math.max(0, fraction));
  return Math.round(clamped * (count - 1));
}
