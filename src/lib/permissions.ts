import { ServiceError } from "@/lib/service-error";

/**
 * Roles, as a lab actually divides work.
 *
 * Capabilities rather than a rank order: a storage manager reorganises freezers
 * without being trusted to redefine what a Sample is, and a rotating student
 * can be read-only without being outside the lab. The built-in roles below are
 * fixed; a lab can add its own (custom_roles), stored on a membership as
 * `role:<id>`, each granting whichever capabilities it was given.
 */
export const ROLES = ["owner", "admin", "member", "storage", "viewer"] as const;
export type Role = (typeof ROLES)[number];

/** Every capability, in the order they're shown when building a role. */
export const CAPABILITY_LIST = [
  "records:write", // register, edit, consume, split, attach
  "storage:write", // create and rearrange locations
  "biobank:manage", // work biobank requests through to pickup
  "biobank:approve", // approve or reject biobank requests (management)
  "schema:write", // define record types, fields and analytes
  "members:manage", // add people, set roles, define roles
  "keys:manage", // issue and revoke API keys
] as const;
export type Capability = (typeof CAPABILITY_LIST)[number];

const BUILT_IN: Record<Role, Capability[]> = {
  owner: ["records:write", "storage:write", "schema:write", "members:manage", "keys:manage", "biobank:manage", "biobank:approve"],
  admin: ["records:write", "storage:write", "schema:write", "members:manage", "keys:manage", "biobank:manage", "biobank:approve"],
  member: ["records:write", "storage:write"],
  // The people who keep the freezers are the ones who pull samples for others.
  storage: ["records:write", "storage:write", "biobank:manage"],
  viewer: [],
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner: "Full access, including members and record types",
  admin: "Full access, including members and record types",
  member: "Register and edit records, use stock, manage storage",
  storage: "Manage storage and stock, and handle biobank requests; no schema or member changes",
  viewer: "Read-only — can search and export, cannot change anything",
};

export const CUSTOM_PREFIX = "role:";

export function isBuiltInRole(role: string): role is Role {
  return (ROLES as readonly string[]).includes(role);
}

/** The custom role id inside `role:<id>`, or null for a built-in role. */
export function customRoleId(role: string) {
  return role.startsWith(CUSTOM_PREFIX) ? role.slice(CUSTOM_PREFIX.length) : null;
}

export function builtInCapabilities(role: string): Capability[] {
  return isBuiltInRole(role) ? BUILT_IN[role] : [];
}

/** Keep only names that are real capabilities. */
export function cleanCapabilities(list: unknown): Capability[] {
  if (!Array.isArray(list)) return [];
  return CAPABILITY_LIST.filter((c) => list.includes(c));
}

/**
 * Who's asking: a resolved grant (a request context carries one, covering
 * custom roles), or a bare built-in role name.
 */
export type Grantee = string | { capabilities: readonly Capability[] };

export function can(who: Grantee, capability: Capability): boolean {
  const caps = typeof who === "string" ? builtInCapabilities(who) : who.capabilities;
  return caps.includes(capability);
}

/**
 * The server-side gate. Render-time hiding of a button is a courtesy; this is
 * the boundary, so every mutating action calls it before doing anything.
 */
export function requireCan(who: Grantee, capability: Capability): void {
  if (!can(who, capability)) {
    throw new ServiceError(
      "Your role in this lab doesn't allow that. Ask an admin if you need access.",
      403
    );
  }
}
