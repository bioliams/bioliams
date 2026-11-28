import { describe, expect, it } from "vitest";
import { can, cleanCapabilities, customRoleId, isBuiltInRole } from "./permissions";

describe("can", () => {
  it("reads built-in roles by name", () => {
    expect(can("admin", "members:manage")).toBe(true);
    expect(can("storage", "biobank:manage")).toBe(true);
    expect(can("storage", "biobank:approve")).toBe(false);
    expect(can("viewer", "records:write")).toBe(false);
  });

  it("uses a resolved grant for custom roles", () => {
    expect(can({ capabilities: ["records:write"] }, "records:write")).toBe(true);
    expect(can({ capabilities: ["records:write"] }, "storage:write")).toBe(false);
  });

  it("grants nothing to an unknown role name", () => {
    expect(can("role:abc", "records:write")).toBe(false);
    expect(can("superuser", "records:write")).toBe(false);
  });
});

describe("role values", () => {
  it("tells built-in roles from custom ones", () => {
    expect(isBuiltInRole("owner")).toBe(true);
    expect(isBuiltInRole("role:1")).toBe(false);
    expect(customRoleId("role:1")).toBe("1");
    expect(customRoleId("owner")).toBeNull();
  });

  it("drops anything that isn't a capability", () => {
    expect(cleanCapabilities(["records:write", "everything", 3])).toEqual(["records:write"]);
    expect(cleanCapabilities("records:write")).toEqual([]);
  });
});
