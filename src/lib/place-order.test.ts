import { describe, expect, it } from "vitest";
import { backupsAfterMain } from "./place-order";

describe("backupsAfterMain", () => {
  it("puts a backup freezer right under the one it copies", () => {
    const list = [
      { id: "b", name: "Back up", mirrorOfId: "m" },
      { id: "m", name: "Main freezer", mirrorOfId: null },
      { id: "x", name: "Other", mirrorOfId: null },
    ];
    expect(backupsAfterMain(list).map((l) => l.id)).toEqual(["m", "b", "x"]);
  });

  it("leaves a backup in place when its main isn't among the siblings", () => {
    const list = [
      { id: "r1", name: "Rack 1", mirrorOfId: "elsewhere" },
      { id: "r2", name: "Rack 2", mirrorOfId: null },
    ];
    expect(backupsAfterMain(list).map((l) => l.id)).toEqual(["r1", "r2"]);
  });
});
