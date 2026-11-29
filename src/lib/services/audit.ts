import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, user } from "@/db/schema";

export async function listAudit(
  orgId: string,
  opts: { targetId?: string; limit?: number; offset?: number } = {}
) {
  const conditions = [eq(auditLog.organizationId, orgId)];
  if (opts.targetId) conditions.push(eq(auditLog.targetId, opts.targetId));

  return db
    .select({
      entry: auditLog,
      actorName: user.name,
      actorImage: user.image,
    })
    .from(auditLog)
    .leftJoin(user, eq(auditLog.actorId, user.id))
    .where(and(...conditions))
    // id breaks ties, so entries made in the same instant keep one order and
    // nothing shows on two pages or none.
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(opts.limit ?? 100)
    .offset(opts.offset ?? 0);
}

/** How many entries the lab's log holds, for paging through it. */
export async function countAudit(orgId: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(auditLog)
    .where(eq(auditLog.organizationId, orgId));
  return row.n;
}
