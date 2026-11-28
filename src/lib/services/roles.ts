import "server-only";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { customRoles, member } from "@/db/schema";
import { logAudit } from "@/lib/audit";
import { ServiceError } from "@/lib/service-error";
import {
  builtInCapabilities,
  cleanCapabilities,
  customRoleId,
  CUSTOM_PREFIX,
  isBuiltInRole,
  type Capability,
} from "@/lib/permissions";

export type CustomRole = typeof customRoles.$inferSelect;

export async function listCustomRoles(orgId: string) {
  return db
    .select()
    .from(customRoles)
    .where(eq(customRoles.organizationId, orgId))
    .orderBy(asc(customRoles.name));
}

/** What a membership's role grants in this lab — built-in or custom. */
export async function capabilitiesOf(orgId: string, role: string): Promise<Capability[]> {
  if (isBuiltInRole(role)) return builtInCapabilities(role);
  const id = customRoleId(role);
  if (!id) return [];
  const [row] = await db
    .select({ capabilities: customRoles.capabilities })
    .from(customRoles)
    .where(and(eq(customRoles.organizationId, orgId), eq(customRoles.id, id)))
    .limit(1);
  return cleanCapabilities(row?.capabilities);
}

/** Refuse a role value that isn't built in or defined in this lab. */
export async function assertRoleExists(orgId: string, role: string) {
  if (isBuiltInRole(role)) return;
  const id = customRoleId(role);
  if (id) {
    const [row] = await db
      .select({ id: customRoles.id })
      .from(customRoles)
      .where(and(eq(customRoles.organizationId, orgId), eq(customRoles.id, id)))
      .limit(1);
    if (row) return;
  }
  throw new ServiceError("Unknown role", 400);
}

export interface RoleInput {
  name: string;
  description?: string | null;
  capabilities: string[];
}

function parse(input: RoleInput) {
  const name = input.name?.trim();
  if (!name) throw new ServiceError("Validation failed", 400, { name: "Name the role" });
  if (name.length > 60) throw new ServiceError("Validation failed", 400, { name: "Keep it under 60 characters" });
  return {
    name,
    description: input.description?.trim() || null,
    capabilities: cleanCapabilities(input.capabilities),
  };
}

function isUniqueViolation(err: unknown) {
  return typeof err === "object" && err !== null && "code" in err && (err as { code: string }).code === "23505";
}

export async function saveCustomRole(orgId: string, actorId: string, id: string | null, input: RoleInput) {
  const values = parse(input);
  try {
    if (!id) {
      const [row] = await db.insert(customRoles).values({ organizationId: orgId, ...values }).returning();
      await logAudit({
        orgId,
        actorId,
        action: "role.create",
        targetKind: "member",
        targetId: row.id,
        targetLabel: row.name,
        diff: { after: { permissions: values.capabilities } },
      });
      return row;
    }
    const [before] = await db
      .select()
      .from(customRoles)
      .where(and(eq(customRoles.organizationId, orgId), eq(customRoles.id, id)))
      .limit(1);
    if (!before) throw new ServiceError("Role not found", 404);
    const [row] = await db
      .update(customRoles)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(customRoles.id, id))
      .returning();
    await logAudit({
      orgId,
      actorId,
      action: "role.update",
      targetKind: "member",
      targetId: id,
      targetLabel: row.name,
      diff: {
        before: { name: before.name, permissions: before.capabilities },
        after: { name: row.name, permissions: row.capabilities },
      },
    });
    return row;
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new ServiceError("Validation failed", 400, { name: "There's already a role with that name" });
    }
    throw err;
  }
}

/** Delete a role nobody holds; people must be moved to another role first. */
export async function deleteCustomRole(orgId: string, actorId: string, id: string) {
  const [row] = await db
    .select()
    .from(customRoles)
    .where(and(eq(customRoles.organizationId, orgId), eq(customRoles.id, id)))
    .limit(1);
  if (!row) throw new ServiceError("Role not found", 404);
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(member)
    .where(and(eq(member.organizationId, orgId), eq(member.role, `${CUSTOM_PREFIX}${id}`)));
  if (n > 0) {
    throw new ServiceError(`${n} member(s) still have this role — give them another role first`, 400);
  }
  await db.delete(customRoles).where(eq(customRoles.id, id));
  await logAudit({ orgId, actorId, action: "role.delete", targetKind: "member", targetId: id, targetLabel: row.name });
}

/** How many members hold each role value, for the roles page. */
export async function roleHolderCounts(orgId: string) {
  const rows = await db
    .select({ role: member.role, n: sql<number>`count(*)::int` })
    .from(member)
    .where(and(eq(member.organizationId, orgId), ne(member.role, "")))
    .groupBy(member.role);
  return Object.fromEntries(rows.map((r) => [r.role, r.n]));
}

export interface RoleOption {
  value: string;
  label: string;
  description: string;
  capabilities: Capability[];
  custom: boolean;
}

/** Every role a member can be given in this lab, built-in first, in the reader's language. */
export async function roleOptions(
  orgId: string,
  t: (key: never) => string
): Promise<RoleOption[]> {
  const tr = t as unknown as (key: string) => string;
  const custom = await listCustomRoles(orgId);
  const { ROLES } = await import("@/lib/permissions");
  return [
    ...ROLES.map((r) => ({
      value: r,
      label: tr(`roles.${r}`),
      description: tr(`roles.desc.${r}`),
      capabilities: builtInCapabilities(r),
      custom: false,
    })),
    ...custom.map((c) => ({
      value: `${CUSTOM_PREFIX}${c.id}`,
      label: c.name,
      description: c.description ?? "",
      capabilities: cleanCapabilities(c.capabilities),
      custom: true,
    })),
  ];
}

/** A role value's label, falling back to the raw value for a deleted role. */
export function roleLabel(options: RoleOption[], role: string) {
  return options.find((o) => o.value === role)?.label ?? role;
}
