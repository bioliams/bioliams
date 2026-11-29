import { describe, it, expect } from "vitest";
import { summariseAudit } from "./audit-summary";
import { createT } from "@/i18n/translate";
import { fa as faMessages } from "@/i18n/messages/fa";
import { formatFieldValue } from "./format-field";

describe("summariseAudit", () => {
  it("spells out what was used and what is left", () => {
    expect(
      summariseAudit("inventory.consume", { used: "2 vials", remaining: "6 vials" })
    ).toBe("Used 2 vials · 6 vials left");
  });

  it("reports a hand-edited quantity as a before and after", () => {
    expect(
      summariseAudit("inventory.update", {
        before: { quantity: "8", unit: "vials" },
        after: { quantity: "7", unit: "vials" },
      })
    ).toBe("Quantity 8 vials → 7 vials");
  });

  it("says nothing when an inventory edit left the quantity alone", () => {
    expect(
      summariseAudit("inventory.update", {
        before: { quantity: "8", unit: "vials" },
        after: { quantity: "8", unit: "vials" },
      })
    ).toBe("");
  });

  it("looks inside the custom-field blob so field edits are visible", () => {
    expect(
      summariseAudit("entity.update", {
        before: { name: "PT-014", data: { volume: 500, sample_type: "Blood" } },
        after: { name: "PT-014", data: { volume: 400, sample_type: "Blood" } },
      })
    ).toBe("volume: 500 → 400");
  });

  it("marks a cleared value as empty rather than dropping it", () => {
    expect(
      summariseAudit("entity.update", {
        before: { data: { lot: "A12" } },
        after: { data: { lot: null } },
      })
    ).toBe("Lot: A12 → empty");
  });

  it("caps a long list of changes", () => {
    const before = { data: { a: 1, b: 1, c: 1, d: 1, e: 1, f: 1 } };
    const after = { data: { a: 2, b: 2, c: 2, d: 2, e: 2, f: 2 } };
    expect(summariseAudit("entity.update", before && { before, after })).toContain("+2 more");
  });

  it("describes a split by aliquot count and what the parent has left", () => {
    expect(
      summariseAudit("entity.split", { aliquots: 8, each: "1 vials", remaining: "4 vials" })
    ).toBe("Split into 8 aliquots of 1 vials · 4 vials left");
  });

  it("keeps the reason on a discard, since that is the point of recording it", () => {
    expect(
      summariseAudit("inventory.discard", {
        amount: "2 vials",
        remaining: "4 vials",
        reason: "thawed overnight",
      })
    ).toBe("2 vials · 4 vials left · reason: thawed overnight");
  });

  it("shows where a transfer went", () => {
    expect(summariseAudit("entity.transfer", { moved: "Box 1 → Box 3" })).toBe("Box 1 → Box 3");
  });

  it("returns nothing for an entry with no diff", () => {
    expect(summariseAudit("entity.delete", null)).toBe("");
  });
});

describe("biobank summaries", () => {
  it("lists only what a new request actually filled in", () => {
    expect(
      summariseAudit("biobank.request", { after: { records: "SMP-000012", neededBy: null } })
    ).toBe("records: SMP-000012");
  });

  it("shows the status move and the biobank's note", () => {
    expect(
      summariseAudit("biobank.ready", {
        before: { status: "processing" },
        after: { status: "ready", note: "Front desk" },
      })
    ).toBe("Status: processing → ready · note: Front desk");
  });
});

describe("record creation in the history", () => {
  it("names fields by their labels and shows dates in the reader's calendar", () => {
    const fa = createT("fa", faMessages);
    const summary = summariseAudit(
      "entity.create",
      { after: { name: "PT-014", data: { volume: 120, collection_date: "2026-06-02" } } },
      fa,
      { volume: "حجم", collection_date: "تاریخ نمونه‌گیری" }
    );
    expect(summary).toContain("حجم: 120");
    expect(summary).toContain("تاریخ نمونه‌گیری: ۱۲ خرداد ۱۴۰۵");
    expect(summary).not.toContain("collection_date");
  });
});

describe("numbers and dates in Persian", () => {
  const fa = createT("fa", faMessages);

  it("writes counts and percentages in Persian digits", () => {
    expect(fa.num(162)).toBe("۱۶۲");
    expect(fa.pct(0.78)).toBe("۷۸٪");
  });

  it("shows a date field in the Solar Hijri calendar", () => {
    expect(formatFieldValue({ key: "d", label: "d", type: "date" }, "2026-06-02", fa)).toBe("۱۲ خرداد ۱۴۰۵");
  });
});
