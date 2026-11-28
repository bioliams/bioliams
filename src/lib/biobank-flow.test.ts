import { describe, expect, it } from "vitest";
import { allowedNext, moveMadeAs, needsResponse, takesStock } from "./biobank-flow";

describe("allowedNext", () => {
  it("makes management approve or reject a new request first", () => {
    expect(allowedNext("requested", ["approver"])).toEqual(["approved", "rejected"]);
    expect(allowedNext("rejected", ["approver"])).toEqual(["requested"]);
  });

  it("keeps the biobank's hands off a request until it's approved", () => {
    expect(allowedNext("requested", ["biobank"])).toEqual([]);
  });

  it("lets the biobank work an approved request through to pickup", () => {
    expect(allowedNext("approved", ["biobank"])).toEqual(["processing", "ready", "declined"]);
    expect(allowedNext("processing", ["biobank"])).toEqual(["ready", "declined"]);
    expect(allowedNext("ready", ["biobank"])).toEqual(["processing", "collected"]);
  });

  it("lets a requester cancel before pickup, and confirm collection after", () => {
    expect(allowedNext("requested", ["requester"])).toEqual(["cancelled"]);
    expect(allowedNext("approved", ["requester"])).toEqual(["cancelled"]);
    expect(allowedNext("processing", ["requester"])).toEqual(["cancelled"]);
    expect(allowedNext("ready", ["requester"])).toEqual(["collected"]);
  });

  it("does not let a requester approve or ready their own request", () => {
    expect(allowedNext("requested", ["requester"])).not.toContain("approved");
    expect(allowedNext("approved", ["requester"])).not.toContain("ready");
  });

  it("combines hats for someone who wears several", () => {
    expect(allowedNext("requested", ["approver", "biobank", "requester"])).toEqual([
      "approved",
      "rejected",
      "cancelled",
    ]);
    expect(allowedNext("approved", ["approver", "biobank"])).toEqual([
      "processing",
      "ready",
      "declined",
    ]);
  });

  it("ends at collected and cancelled", () => {
    expect(allowedNext("collected", ["approver", "biobank", "requester"])).toEqual([]);
    expect(allowedNext("cancelled", ["approver", "biobank", "requester"])).toEqual([]);
  });

  it("lets only the biobank reopen a declined request", () => {
    expect(allowedNext("declined", ["biobank"])).toEqual(["approved"]);
    expect(allowedNext("declined", ["requester"])).toEqual([]);
  });
});

describe("moveMadeAs", () => {
  it("names the hat a move is made in", () => {
    expect(moveMadeAs("requested", "approved", ["approver", "biobank"])).toBe("approver");
    expect(moveMadeAs("approved", "ready", ["approver", "biobank"])).toBe("biobank");
    expect(moveMadeAs("ready", "collected", ["requester"])).toBe("requester");
    expect(moveMadeAs("requested", "ready", ["biobank"])).toBeNull();
  });
});

describe("needsResponse", () => {
  it("requires a reason to decline or reject", () => {
    expect(needsResponse("declined")).toBe(true);
    expect(needsResponse("rejected")).toBe(true);
    expect(needsResponse("ready")).toBe(false);
  });
});

describe("takesStock", () => {
  it("takes stock when samples are handed over", () => {
    expect(takesStock("ready")).toBe(true);
    expect(takesStock("collected")).toBe(true);
    expect(takesStock("approved")).toBe(false);
  });
});
