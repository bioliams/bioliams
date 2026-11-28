/**
 * Create the master admin for a managed install (ACCOUNTS_MODE=managed), where
 * nobody can sign up: makes the lab if it doesn't exist and an owner account
 * with a username and password. Run again with an existing username to reset
 * that account's password.
 *
 * Usage: npm run admin:create -- <username> "<Full name>" "<Lab name>" [password]
 */
import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { db } from "../src/db";
import { account, member, organization, session, user } from "../src/db/schema";
import { seedOrganization } from "../src/lib/services/seed-org";
import { generatePassword } from "../src/lib/services/accounts";

async function main() {
  const [rawUsername, name, labName, given] = process.argv.slice(2);
  const username = rawUsername?.trim().toLowerCase();
  if (!username || !name || !labName) {
    console.error('Usage: npm run admin:create -- <username> "<Full name>" "<Lab name>" [password]');
    process.exit(1);
  }
  const password = given || generatePassword(12);
  if (password.length < 8) throw new Error("Password must be at least 8 characters");
  const hash = await hashPassword(password);

  const slug =
    labName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `lab-${Date.now()}`;
  let [org] = await db.select().from(organization).where(eq(organization.slug, slug)).limit(1);
  if (!org) {
    [org] = await db
      .insert(organization)
      .values({ id: crypto.randomUUID(), name: labName, slug })
      .returning();
    await seedOrganization(org.id);
    console.log(`Created lab "${labName}" (${slug})`);
  }

  const [existing] = await db.select().from(user).where(eq(user.username, username)).limit(1);
  let userId = existing?.id;
  if (existing) {
    await db.update(account).set({ password: hash, updatedAt: new Date() }).where(eq(account.userId, existing.id));
    await db.delete(session).where(eq(session.userId, existing.id));
    console.log(`Reset the password for ${username}`);
  } else {
    userId = crypto.randomUUID();
    await db.insert(user).values({
      id: userId,
      name,
      email: `${username}@users.invalid`,
      username,
      displayUsername: username,
    });
    await db.insert(account).values({
      id: crypto.randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: hash,
    });
    console.log(`Created user ${username}`);
  }

  const [membership] = await db.select().from(member).where(eq(member.userId, userId!));
  if (!membership) {
    await db.insert(member).values({ id: crypto.randomUUID(), organizationId: org.id, userId: userId!, role: "owner" });
  } else if (membership.organizationId === org.id && membership.role !== "owner") {
    await db.update(member).set({ role: "owner" }).where(eq(member.id, membership.id));
  }

  console.log(`\nSign in with:\n  username: ${username}\n  password: ${password}\n`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
