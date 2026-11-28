import { describe, expect, it } from "vitest";
import {
  formatJalaliInput,
  isoToJalali,
  jalaliMonthLength,
  jalaliToIso,
  jalaliWeekday,
  parseJalaliInput,
} from "./jalali";

/** What the platform's own Persian calendar says a Gregorian day is. */
function intlJalali(d: Date) {
  const parts = new Intl.DateTimeFormat("en-US-u-ca-persian", {
    timeZone: "UTC",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value.replace(/\D/g, ""));
  return { jy: get("year"), jm: get("month"), jd: get("day") };
}

describe("jalali", () => {
  it("knows well-known dates", () => {
    expect(isoToJalali("2026-03-21")).toEqual({ jy: 1405, jm: 1, jd: 1 });
    expect(isoToJalali("2026-11-11")).toEqual({ jy: 1405, jm: 8, jd: 20 });
    expect(isoToJalali("2025-03-20")).toEqual({ jy: 1403, jm: 12, jd: 30 });
    expect(jalaliToIso(1403, 12, 30)).toBe("2025-03-20");
  });

  it("agrees with Intl's Persian calendar for every day from 1990 to 2060", () => {
    const start = Date.UTC(1990, 0, 1);
    const end = Date.UTC(2060, 0, 1);
    for (let t = start; t < end; t += 86_400_000) {
      const d = new Date(t);
      const iso = d.toISOString().slice(0, 10);
      const j = isoToJalali(iso)!;
      expect(j, iso).toEqual(intlJalali(d));
      expect(jalaliToIso(j.jy, j.jm, j.jd)).toBe(iso);
    }
  }, 30_000); // ~25,000 days through Intl: slow, not wrong

  it("knows month lengths and leap Esfand", () => {
    expect(jalaliMonthLength(1405, 1)).toBe(31);
    expect(jalaliMonthLength(1405, 7)).toBe(30);
    expect(jalaliMonthLength(1403, 12)).toBe(30);
    expect(jalaliMonthLength(1404, 12)).toBe(29);
  });

  it("puts Saturday first", () => {
    // 2026-11-14 is a Saturday.
    const j = isoToJalali("2026-11-14")!;
    expect(jalaliWeekday(j.jy, j.jm, j.jd)).toBe(0);
  });

  it("reads typed dates in any digits and separators", () => {
    expect(parseJalaliInput("1405/8/20")).toBe("2026-11-11");
    expect(parseJalaliInput("۱۴۰۵/۰۸/۲۰")).toBe("2026-11-11");
    expect(parseJalaliInput(" 1405-08-20 ")).toBe("2026-11-11");
    expect(parseJalaliInput("1404/12/30")).toBeNull();
    expect(parseJalaliInput("1405/13/01")).toBeNull();
    expect(parseJalaliInput("nonsense")).toBeNull();
  });

  it("round-trips the text field", () => {
    expect(formatJalaliInput("2026-11-11")).toBe("1405/08/20");
    expect(formatJalaliInput("")).toBe("");
    expect(formatJalaliInput("2026-02-30")).toBe("");
  });
});
