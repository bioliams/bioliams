"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { member } from "@/db/schema";
import { requireOrg } from "@/lib/tenant";
import { requireCan } from "@/lib/permissions";
import { assertRoleExists, deleteCustomRole, saveCustomRole, type RoleInput } from "@/lib/services/roles";
import { logAudit } from "@/lib/audit";
import { ServiceError } from "@/lib/service-error";
import { type ActionResult, actionError } from "@/lib/action-result";
import {
  changeOwnPassword,
  createManagedUser,
  removeMember,
  renameMember,
  resetMemberPassword,
} from "@/lib/services/accounts";

export async function setMemberRoleAction(
  memberId: string,
  role: string
): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "members:manage");
    await assertRoleExists(ctx.orgId, role);

    const [target] = await db
      .select()
      .from(member)
      .where(and(eq(member.organizationId, ctx.orgId), eq(member.id, memberId)))
      .limit(1);
    if (!target) throw new ServiceError("Member not found", 404);

    // Locking yourself out of your own lab is not a recoverable mistake.
    if (target.userId === ctx.userId) {
      throw new ServiceError("You can't change your own role — ask another admin", 400);
    }
    if (target.role === "owner") {
      const others = await db
        .select({ id: member.id })
        .from(member)
        .where(
          and(
            eq(member.organizationId, ctx.orgId),
            eq(member.role, "owner"),
            ne(member.id, memberId)
          )
        );
      if (others.length === 0) throw new ServiceError("A lab needs at least one owner", 400);
    }

    await db
      .update(member)
      .set({ role })
      .where(and(eq(member.organizationId, ctx.orgId), eq(member.id, memberId)));

    await logAudit({
      orgId: ctx.orgId,
      actorId: ctx.userId,
      action: "member.role",
      targetKind: "member",
      targetId: memberId,
      diff: { before: { role: target.role }, after: { role } },
    });

    revalidatePath("/settings/members");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

export async function createUserAction(input: {
  name: string;
  username: string;
  role: string;
  password?: string | null;
}): Promise<ActionResult<{ username: string; password: string }>> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "members:manage");
    const { username, password } = await createManagedUser(ctx.orgId, ctx.userId, input);
    revalidatePath("/settings/members");
    return { ok: true, value: { username, password } };
  } catch (err) {
    return actionError(err);
  }
}

export async function resetPasswordAction(
  memberId: string,
  password?: string | null
): Promise<ActionResult<{ username: string; password: string }>> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "members:manage");
    const value = await resetMemberPassword(ctx.orgId, ctx.userId, memberId, password);
    return { ok: true, value };
  } catch (err) {
    return actionError(err);
  }
}

export async function removeMemberAction(memberId: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "members:manage");
    await removeMember(ctx.orgId, ctx.userId, memberId);
    revalidatePath("/settings/members");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

export async function changeOwnPasswordAction(current: string, next: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    await changeOwnPassword(ctx.userId, current, next);
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

export async function saveRoleAction(id: string | null, input: RoleInput): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "members:manage");
    await saveCustomRole(ctx.orgId, ctx.userId, id, input);
    revalidatePath("/settings/roles");
    revalidatePath("/settings/members");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

export async function deleteRoleAction(id: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "members:manage");
    await deleteCustomRole(ctx.orgId, ctx.userId, id);
    revalidatePath("/settings/roles");
    revalidatePath("/settings/members");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

export async function renameMemberAction(memberId: string, name: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "members:manage");
    await renameMember(ctx.orgId, ctx.userId, memberId, name);
    revalidatePath("/settings/members");
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}
