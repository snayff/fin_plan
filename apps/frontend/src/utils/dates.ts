/**
 * Shared date helpers. Components use these rather than writing their own.
 *
 * Two kinds of date are in play:
 *
 * - **Calendar dates the user picks or reads** (a balance date, a period
 *   start, "today" in a date input) are the user's *local* calendar day,
 *   written `YYYY-MM-DD`. Using UTC here would give yesterday's date for the
 *   first hour after midnight in British Summer Time.
 * - **Server-side day boundaries** (what counts as disposed today, days until
 *   a shortfall) follow the backend, which works in UTC calendar days.
 */

import { differenceInMonths, parseISO } from "date-fns";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : parseISO(value);
}

// ─── Calendar dates (local) ───────────────────────────────────────────────────

/** A date as the local calendar day, `YYYY-MM-DD` (the `<input type="date">` format). */
export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Today's local calendar day, `YYYY-MM-DD`. */
export function todayISO(now: Date = new Date()): string {
  return toISODate(now);
}

/**
 * The `YYYY-MM-DD` part of a server date (a full ISO timestamp or a bare
 * date), for a date input. Empty when there is no date.
 */
export function isoDateOnly(value: string | null | undefined): string {
  if (!value) return "";
  return value.length >= 10 ? value.slice(0, 10) : value;
}

// ─── Display ──────────────────────────────────────────────────────────────────

/** "9 Dec 2026". */
export function formatShortDate(value: Date | string): string {
  return toDate(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** "Dec 2026". */
export function formatMonthYear(value: Date | string): string {
  return toDate(value).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
}

// ─── Staleness ────────────────────────────────────────────────────────────────

/** Whole calendar months elapsed since `lastReviewedAt`. */
export function monthsElapsed(lastReviewedAt: Date | string, now: Date = new Date()): number {
  return differenceInMonths(now, toDate(lastReviewedAt));
}

/** True when `lastReviewedAt` is at least `thresholdMonths` calendar months before `now`. */
export function isStale(
  lastReviewedAt: Date | string,
  thresholdMonths: number,
  now: Date = new Date()
): boolean {
  return monthsElapsed(lastReviewedAt, now) >= thresholdMonths;
}

/** "Last reviewed: 3 months ago" and its this-month / one-month forms. */
export function stalenessLabel(lastReviewedAt: Date | string, now: Date = new Date()): string {
  const months = monthsElapsed(lastReviewedAt, now);
  if (months === 0) return "Last reviewed: this month";
  if (months === 1) return "Last reviewed: 1 month ago";
  return `Last reviewed: ${months} months ago`;
}

// ─── UTC days (matching the backend) ──────────────────────────────────────────

/** Midnight UTC at the start of `d`'s UTC calendar day. */
export function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Whole UTC calendar days from today to a `YYYY-MM-DD` date (never negative). */
export function utcDaysUntil(isoDate: string, now: Date = new Date()): number {
  const target = new Date(`${isoDate}T00:00:00.000Z`).getTime();
  return Math.max(0, Math.floor((target - startOfUtcDay(now).getTime()) / MS_PER_DAY));
}

/**
 * Whether a holding with this disposal date is disposed as of today. Matches
 * the backend's active filter: active while the disposal date is unset or
 * after the start of today (UTC).
 */
export function isDisposed(disposedAt: Date | string | null, now: Date = new Date()): boolean {
  if (disposedAt == null) return false;
  return toDate(disposedAt).getTime() <= startOfUtcDay(now).getTime();
}
