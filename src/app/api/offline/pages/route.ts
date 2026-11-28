import { NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { entities, entityTypes } from "@/db/schema";
import { requireOrg } from "@/lib/tenant";
import { projectScope } from "@/lib/services/projects";

export const dynamic = "force-dynamic";

/** Record pages saved ahead per device: the most recently changed ones. */
const RECORD_PAGES = 400;

/**
 * The pages this person should have on their device for working offline:
 * every section they'd move between, every record list, and the records
 * most likely to be needed — only ones they're allowed to see.
 */
export async function GET() {
  const ctx = await requireOrg();
  const scope = projectScope(ctx.projectIds);
  const [types, records] = await Promise.all([
    db.select({ slug: entityTypes.slug }).from(entityTypes).where(eq(entityTypes.organizationId, ctx.orgId)),
    db
      .select({ displayId: entities.displayId, slug: entityTypes.slug })
      .from(entities)
      .innerJoin(entityTypes, eq(entities.entityTypeId, entityTypes.id))
      .where(and(eq(entities.organizationId, ctx.orgId), isNull(entities.deletedAt), ...(scope ? [scope] : [])))
      .orderBy(desc(entities.updatedAt))
      .limit(RECORD_PAGES),
  ]);

  const urls = [
    "/",
    "/inventory/use",
    "/scan",
    "/biobank",
    "/results",
    "/results/analytes",
    "/locations",
    "/inventory",
    "/purchasing",
    "/notifications",
    ...types.map((t) => `/t/${t.slug}`),
    ...records.map((r) => `/t/${r.slug}/${r.displayId}`),
  ];
  return NextResponse.json({ urls }, { headers: { "Cache-Control": "no-store" } });
}
