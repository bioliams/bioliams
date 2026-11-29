import { describe, expect, it } from "vitest";
import { nextName } from "./next-name";
import { nextFreeWell } from "./well";

describe("nextName", () => {
  it("counts a trailing number up", () => {
    expect(nextName("PT-014 plasma aliquot 1")).toBe("PT-014 plasma aliquot 2");
    expect(nextName("T-09")).toBe("T-10");
    expect(nextName("S007")).toBe("S008");
  });
  it("suggests nothing when there is no number to count", () => {
    expect(nextName("Mouse liver")).toBe("");
  });
});

describe("nextFreeWell", () => {
  it("moves along the row, then to the next row", () => {
    expect(nextFreeWell(2, 3, [], { row: 0, col: 0 })).toEqual({ row: 0, col: 1 });
    expect(nextFreeWell(2, 3, [], { row: 0, col: 2 })).toEqual({ row: 1, col: 0 });
  });
  it("skips taken wells and wraps to the start", () => {
    expect(nextFreeWell(2, 2, [{ row: 1, col: 1 }, { row: 0, col: 0 }], { row: 1, col: 0 })).toEqual({ row: 0, col: 1 });
  });
  it("starts at A1 with nothing chosen, and gives up when the box is full", () => {
    expect(nextFreeWell(2, 2, [], null)).toEqual({ row: 0, col: 0 });
    expect(nextFreeWell(1, 2, [{ row: 0, col: 0 }, { row: 0, col: 1 }], null)).toBeNull();
  });
});
