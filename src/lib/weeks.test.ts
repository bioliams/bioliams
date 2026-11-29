import { describe, expect, it } from "vitest";
import { fillWeeks, weekStart } from "./weeks";

describe("weekStart", () => {
  it("is the Monday of the week, like Postgres' date_trunc('week')", () => {
    expect(weekStart(new Date("2026-11-29T10:00:00Z"))).toBe("2026-11-23"); // a Sunday
    expect(weekStart(new Date("2026-11-23T00:00:00Z"))).toBe("2026-11-23"); // a Monday
  });
});

describe("fillWeeks", () => {
  it("lays rows onto a fixed run of weeks, empty weeks included", () => {
    const filled = fillWeeks(
      [{ week: "2026-11-09", count: 4 }],
      3,
      (week) => ({ week, count: 0 }),
      new Date("2026-11-25T12:00:00Z")
    );
    expect(filled).toEqual([
      { week: "2026-11-09", count: 4 },
      { week: "2026-11-16", count: 0 },
      { week: "2026-11-23", count: 0 },
    ]);
  });
});
