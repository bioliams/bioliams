import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { entities, entityTypes, inventoryEvents, locations, invitation, member } from "@/db/schema";

/** Set when someone hides the checklist; the dashboard then leaves it out. */
export const SETUP_HIDDEN_COOKIE = "setup-hidden";

export type SetupStepKey = "storage" | "record" | "use" | "invite";

export interface SetupStep {
  key: SetupStepKey;
  done: boolean;
  href: string;
}

/**
 * The first four things a new lab does, each ticked off by what's actually in
 * the database — not by a checkbox someone has to remember to click.
 */
export async function setupProgress(orgId: string): Promise<SetupStep[]> {
  const n = sql<number>`count(*)::int`;
  const [[locs], [recs], [used], [people], [invites], types] = await Promise.all([
    db.select({ n }).from(locations).where(eq(locations.organizationId, orgId)),
    db
      .select({ n })
      .from(entities)
      .where(and(eq(entities.organizationId, orgId), isNull(entities.deletedAt))),
    db
      .select({ n })
      .from(inventoryEvents)
      .where(and(eq(inventoryEvents.organizationId, orgId), eq(inventoryEvents.kind, "consume"))),
    db.select({ n }).from(member).where(eq(member.organizationId, orgId)),
    db
      .select({ n })
      .from(invitation)
      .where(and(eq(invitation.organizationId, orgId), eq(invitation.status, "pending"))),
    db
      .select({ slug: entityTypes.slug, isInventory: entityTypes.isInventory })
      .from(entityTypes)
      .where(eq(entityTypes.organizationId, orgId))
      .orderBy(entityTypes.name),
  ]);

  // The first record is most useful as something with stock, so step three
  // has something to use.
  const firstType = types.find((t) => t.isInventory) ?? types[0];
  return [
    { key: "storage", done: locs.n > 0, href: "/locations" },
    {
      key: "record",
      done: recs.n > 0,
      href: firstType ? `/t/${firstType.slug}?new=1` : "/settings/types",
    },
    { key: "use", done: used.n > 0, href: "/inventory/use" },
    { key: "invite", done: people.n > 1 || invites.n > 0, href: "/settings/members" },
  ];
}
