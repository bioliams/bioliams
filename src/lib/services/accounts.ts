import "server-only";
import { randomInt } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { db } from "@/db";
import { account, member, session, user } from "@/db/schema";
import { logAudit } from "@/lib/audit";
import { ServiceError } from "@/lib/service-error";
import { assertRoleExists } from "./roles";

/**
 * Accounts an admin hands out by hand: no email, no invitation — a username
 * and a password the admin passes on in person. Passwords are stored hashed
 * like any other, so the admin sees one exactly once, when it's set.
 */

const USERNAME = /^[a-z0-9][a-z0-9._-]{2,31}$/;
export const MIN_PASSWORD = 8;

/** Easy to read aloud and type: no 0/O or 1/l/I. */
export function generatePassword(length = 10) {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length }, () => chars[randomInt(chars.length)]).join("");
}

function checkPassword(raw: string | null | undefined) {
  const password = raw?.trim() ? raw : generatePassword();
  if (password.length < MIN_PASSWORD) {
    throw new ServiceError("Validation failed", 400, {
      password: `Use at least ${MIN_PASSWORD} characters`,
    });
  }
  if (password.length > 128) {
    throw new ServiceError("Validation failed", 400, { password: "Use at most 128 characters" });
  }
  return password;
}

/** better-auth needs an email; managed accounts get one that can never receive mail. */
function placeholderEmail(username: string) {
  return `${username}@users.invalid`;
}

export interface ManagedUserInput {
  name: string;
  username: string;
  role: string;
  /** Blank generates one. */
  password?: string | null;
}

export async function createManagedUser(orgId: string, actorId: string | null, input: ManagedUserInput) {
  const name = input.name?.trim();
  const username = input.username?.trim().toLowerCase();
  if (!name) throw new ServiceError("Validation failed", 400, { name: "Give their full name" });
  if (!username || !USERNAME.test(username)) {
    throw new ServiceError("Validation failed", 400, {
      username: "3–32 characters: lowercase letters, digits, dot, dash or underscore",
    });
  }
  await assertRoleExists(orgId, input.role);
  const password = checkPassword(input.password);

  const [taken] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.username, username))
    .limit(1);
  if (taken) throw new ServiceError("Validation failed", 400, { username: "That username is taken" });

  const hash = await hashPassword(password);
  const userId = crypto.randomUUID();
  await db.transaction(async (tx) => {
    const now = new Date();
    await tx.insert(user).values({
      id: userId,
      name,
      email: placeholderEmail(username),
      emailVerified: false,
      username,
      displayUsername: username,
      createdAt: now,
      updatedAt: now,
    });
    // The same credential row better-auth writes on sign-up.
    await tx.insert(account).values({
      id: crypto.randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: hash,
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(member).values({
      id: crypto.randomUUID(),
      organizationId: orgId,
      userId,
      role: input.role,
      createdAt: now,
    });
    await logAudit(
      {
        orgId,
        actorId,
        action: "member.create",
        targetKind: "member",
        targetId: userId,
        targetLabel: `${name} (${username})`,
        diff: { after: { username, role: input.role } },
      },
      tx
    );
  });
  return { userId, username, password };
}

async function memberOf(orgId: string, memberId: string) {
  const [row] = await db
    .select({ member, user })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(and(eq(member.organizationId, orgId), eq(member.id, memberId)))
    .limit(1);
  if (!row) throw new ServiceError("Member not found", 404);
  return row;
}

/**
 * Set a new password for a member and sign them out everywhere, so whoever
 * had the old one is out too.
 */
export async function resetMemberPassword(
  orgId: string,
  actorId: string,
  memberId: string,
  raw?: string | null
) {
  const { user: target } = await memberOf(orgId, memberId);
  // An admin of one lab mustn't take over an account that belongs to others too.
  const [elsewhere] = await db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.userId, target.id), ne(member.organizationId, orgId)))
    .limit(1);
  if (elsewhere) {
    throw new ServiceError("This person also belongs to another lab — they must change their own password", 400);
  }
  const password = checkPassword(raw);
  const hash = await hashPassword(password);
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(account)
      .set({ password: hash, updatedAt: new Date() })
      .where(and(eq(account.userId, target.id), eq(account.providerId, "credential")))
      .returning({ id: account.id });
    if (updated.length === 0) {
      await tx.insert(account).values({
        id: crypto.randomUUID(),
        accountId: target.id,
        providerId: "credential",
        userId: target.id,
        password: hash,
      });
    }
    if (target.id !== actorId) await tx.delete(session).where(eq(session.userId, target.id));
    await logAudit(
      {
        orgId,
        actorId,
        action: "member.password",
        targetKind: "member",
        targetId: target.id,
        targetLabel: target.username ? `${target.name} (${target.username})` : target.name,
      },
      tx
    );
  });
  return { password, username: target.username ?? target.email };
}

/** Take someone out of the lab and end their sessions. Their history stays. */
export async function removeMember(orgId: string, actorId: string, memberId: string) {
  const { member: m, user: target } = await memberOf(orgId, memberId);
  if (target.id === actorId) throw new ServiceError("You can't remove yourself — ask another admin", 400);
  if (m.role === "owner") {
    const owners = await db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.organizationId, orgId), eq(member.role, "owner"), ne(member.id, memberId)));
    if (owners.length === 0) throw new ServiceError("A lab needs at least one owner", 400);
  }
  await db.transaction(async (tx) => {
    await tx.delete(member).where(eq(member.id, memberId));
    await tx.delete(session).where(eq(session.userId, target.id));
    await logAudit(
      {
        orgId,
        actorId,
        action: "member.remove",
        targetKind: "member",
        targetId: target.id,
        targetLabel: target.username ? `${target.name} (${target.username})` : target.name,
      },
      tx
    );
  });
}

/** A signed-in person changing their own password. */
export async function changeOwnPassword(userId: string, current: string, next: string) {
  const { verifyPassword } = await import("better-auth/crypto");
  const [cred] = await db
    .select()
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
    .limit(1);
  if (!cred?.password || !(await verifyPassword({ hash: cred.password, password: current }))) {
    throw new ServiceError("Validation failed", 400, { current: "That's not your current password" });
  }
  if (!next || next.length < MIN_PASSWORD) {
    throw new ServiceError("Validation failed", 400, { next: `Use at least ${MIN_PASSWORD} characters` });
  }
  await db
    .update(account)
    .set({ password: await hashPassword(next), updatedAt: new Date() })
    .where(eq(account.id, cred.id));
}

/** Change how a member's name is written — e.g. in Persian for a Persian lab. */
export async function renameMember(orgId: string, actorId: string, memberId: string, rawName: string) {
  const name = rawName?.trim();
  if (!name) throw new ServiceError("Validation failed", 400, { name: "Give their full name" });
  if (name.length > 120) throw new ServiceError("Validation failed", 400, { name: "Keep it under 120 characters" });
  const { user: target } = await memberOf(orgId, memberId);
  await db.update(user).set({ name, updatedAt: new Date() }).where(eq(user.id, target.id));
  await logAudit({
    orgId,
    actorId,
    action: "member.rename",
    targetKind: "member",
    targetId: target.id,
    targetLabel: name,
    diff: { before: { name: target.name }, after: { name } },
  });
}
