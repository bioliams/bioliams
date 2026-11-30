import { describe, it, expect } from "vitest";
import { codeFromScan, usKeyChar } from "@/app/(app)/scan/scanner";

describe("codeFromScan", () => {
  it("pulls the ID out of a scanned label URL", () => {
    expect(codeFromScan("https://bioliams.vercel.app/s/RGT-000006")).toBe("RGT-000006");
  });

  it("handles a percent-encoded ID", () => {
    expect(codeFromScan("https://lab.example.com/s/SMP%2D000142")).toBe("SMP-000142");
  });

  it("accepts a bare ID from a 1D barcode", () => {
    expect(codeFromScan("smp-000142")).toBe("SMP-000142");
  });

  it("leaves an unrelated URL alone rather than guessing", () => {
    expect(codeFromScan("https://example.com/other/thing")).toBe(
      "HTTPS://EXAMPLE.COM/OTHER/THING"
    );
  });
});

describe("usKeyChar", () => {
  // What a USB scanner presses for "https://x.ir/s/SMP-000014", typed on a
  // computer whose layout is Persian: the keys, not the characters.
  const press = (text: string) =>
    [...text].map((ch) => {
      if (/[a-z]/.test(ch)) return ["Key" + ch.toUpperCase(), false] as const;
      if (/[A-Z]/.test(ch)) return ["Key" + ch, true] as const;
      if (/[0-9]/.test(ch)) return ["Digit" + ch, false] as const;
      return ({ ":": ["Semicolon", true], "/": ["Slash", false], ".": ["Period", false], "-": ["Minus", false] } as const)[
        ch as ":" | "/" | "." | "-"
      ];
    });

  it("rebuilds a scanned label link whatever the keyboard layout", () => {
    const text = "https://x.ir/s/SMP-000014";
    expect(press(text).map(([code, shift]) => usKeyChar(code, shift)).join("")).toBe(text);
  });

  it("ignores keys that aren't characters", () => {
    expect(usKeyChar("Enter", false)).toBeNull();
    expect(usKeyChar("Backspace", false)).toBeNull();
  });
});
