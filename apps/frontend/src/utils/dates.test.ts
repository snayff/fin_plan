import { describe, it, expect } from "bun:test";
import {
  formatMonthYear,
  formatShortDate,
  isDisposed,
  isoDateOnly,
  isStale,
  monthsElapsed,
  stalenessLabel,
  startOfUtcDay,
  toISODate,
  todayISO,
  utcDaysUntil,
} from "./dates";

describe("monthsElapsed / isStale / stalenessLabel", () => {
  it.each([
    ["a date within the same month", new Date("2026-03-01"), "2026-03-15", 0],
    ["a date exactly 3 months ago", new Date("2026-03-10"), "2026-06-15", 3],
    ["an ISO string input", "2026-03-10T00:00:00Z", "2026-06-15", 3],
  ])("monthsElapsed counts %s", (_name, reviewed, now, expected) => {
    expect(monthsElapsed(reviewed, new Date(now))).toBe(expected);
  });

  it.each([
    ["within threshold", "2026-01-20", "2026-03-15", false],
    ["at or past threshold", "2026-03-10", "2026-09-15", true],
  ])("isStale is %s → %p", (_name, reviewed, now, expected) => {
    expect(isStale(new Date(reviewed), 6, new Date(now))).toBe(expected);
  });

  it.each([
    ["2026-03-01", "2026-03-15", "this month"],
    ["2026-03-10", "2026-04-15", "1 month ago"],
    ["2026-03-10", "2026-08-15", "5 months ago"],
  ])("stalenessLabel(%s, now %s) → %s", (reviewed, now, label) => {
    expect(stalenessLabel(new Date(reviewed), new Date(now))).toBe(`Last reviewed: ${label}`);
  });
});

describe("toISODate / todayISO", () => {
  it("uses the local calendar day, not the UTC one", () => {
    // 00:30 local on 10 June — in any timezone ahead of UTC this is still 9 June in UTC.
    const lateNight = new Date(2026, 5, 10, 0, 30);
    expect(toISODate(lateNight)).toBe("2026-06-10");
    expect(todayISO(lateNight)).toBe("2026-06-10");
  });

  it("zero-pads month and day", () => {
    expect(toISODate(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("isoDateOnly", () => {
  it("keeps the date part of a timestamp", () => {
    expect(isoDateOnly("2026-03-10T12:34:56.000Z")).toBe("2026-03-10");
  });

  it("is empty for a missing date", () => {
    expect(isoDateOnly(null)).toBe("");
    expect(isoDateOnly(undefined)).toBe("");
  });
});

describe("formatShortDate / formatMonthYear", () => {
  it("formats day, short month and year", () => {
    expect(formatShortDate(new Date(2026, 2, 9))).toBe("9 Mar 2026");
  });

  it("formats short month and year", () => {
    expect(formatMonthYear(new Date(2026, 2, 9))).toBe("Mar 2026");
  });
});

describe("UTC day helpers", () => {
  it("startOfUtcDay drops the time of day in UTC", () => {
    expect(startOfUtcDay(new Date("2026-03-10T18:45:00Z")).toISOString()).toBe(
      "2026-03-10T00:00:00.000Z"
    );
  });

  it("utcDaysUntil counts whole UTC days and never goes negative", () => {
    const now = new Date("2026-03-10T23:59:00Z");
    expect(utcDaysUntil("2026-03-10", now)).toBe(0);
    expect(utcDaysUntil("2026-03-13", now)).toBe(3);
    expect(utcDaysUntil("2026-03-01", now)).toBe(0);
  });
});

describe("isDisposed", () => {
  const now = new Date("2026-03-10T12:00:00Z");

  it.each([
    // true from the disposal day on (UTC), as the backend counts it
    ["no disposal date", null, false],
    ["disposed today", "2026-03-10T00:00:00.000Z", true],
    ["disposed earlier", "2026-03-01T00:00:00.000Z", true],
    ["a disposal date after today", "2026-03-11T00:00:00.000Z", false],
  ])("%s → %p", (_name, date, expected) => {
    expect(isDisposed(date, now)).toBe(expected);
  });
});
