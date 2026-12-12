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

describe("monthsElapsed", () => {
  it("returns 0 for a date within the same month", () => {
    const now = new Date("2026-03-15");
    const reviewed = new Date("2026-03-01");
    expect(monthsElapsed(reviewed, now)).toBe(0);
  });

  it("returns 3 for a date exactly 3 months ago", () => {
    const now = new Date("2026-06-15");
    const reviewed = new Date("2026-03-10");
    expect(monthsElapsed(reviewed, now)).toBe(3);
  });

  it("accepts ISO string input", () => {
    const now = new Date("2026-06-15");
    expect(monthsElapsed("2026-03-10T00:00:00Z", now)).toBe(3);
  });
});

describe("isStale", () => {
  it("returns false when within threshold", () => {
    const now = new Date("2026-03-15");
    const reviewed = new Date("2026-01-20");
    expect(isStale(reviewed, 6, now)).toBe(false);
  });

  it("returns true when at or past threshold", () => {
    const now = new Date("2026-09-15");
    const reviewed = new Date("2026-03-10");
    expect(isStale(reviewed, 6, now)).toBe(true);
  });
});

describe("stalenessLabel", () => {
  it("returns 'this month' for recent review", () => {
    const now = new Date("2026-03-15");
    const reviewed = new Date("2026-03-01");
    expect(stalenessLabel(reviewed, now)).toBe("Last reviewed: this month");
  });

  it("returns '1 month ago' for singular", () => {
    const now = new Date("2026-04-15");
    const reviewed = new Date("2026-03-10");
    expect(stalenessLabel(reviewed, now)).toBe("Last reviewed: 1 month ago");
  });

  it("returns 'N months ago' for plural", () => {
    const now = new Date("2026-08-15");
    const reviewed = new Date("2026-03-10");
    expect(stalenessLabel(reviewed, now)).toBe("Last reviewed: 5 months ago");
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

  it("is false with no disposal date", () => {
    expect(isDisposed(null, now)).toBe(false);
  });

  it("is true from the disposal day on (UTC), as the backend counts it", () => {
    expect(isDisposed("2026-03-10T00:00:00.000Z", now)).toBe(true);
    expect(isDisposed("2026-03-01T00:00:00.000Z", now)).toBe(true);
  });

  it("is false for a disposal date after today", () => {
    expect(isDisposed("2026-03-11T00:00:00.000Z", now)).toBe(false);
  });
});
