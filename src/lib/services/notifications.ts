import "server-only";
import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  customRoles,
  biobankRequests,
  entities,
  entityTypes,
  inventoryItems,
  member,
  notificationReads,
  notifications,
  organization,
  projectMembers,
  user,
  STOCK_ALERT_KINDS,
  type RequestNoticeKind,
} from "@/db/schema";
import { evaluateStock } from "@/lib/stock-alerts";
import { en } from "@/i18n/messages/en";
import { escapeHtml, sendEmail } from "@/lib/email";
import { baseUrl } from "@/lib/auth";
import type { T } from "@/i18n/translate";
import { projectScope } from "./projects";
import { hasMovements } from "./inventory";
import { can, cleanCapabilities, CUSTOM_PREFIX, type Capability } from "@/lib/permissions";
import type { Tx } from "@/db";

/** Roles that hear about alarms by email; everyone sees them in the app. */
const EMAILED_ROLES = ["owner", "admin", "storage"];

type Raised = { id: string; entityId: string; kind: string; message: string };

/**
 * Bring the open alarms in line with the stock as it stands.
 *
 * Alarms are derived, not hand-raised: every path that changes stock —
 * consumption, purchases received, biobank pickups, hand edits, the API — is
 * covered by re-evaluating here, and expiry needs re-evaluating anyway because
 * time passes without anyone touching the item. It runs on page loads and on
 * a daily schedule; when nothing changed it only reads.
 *
 * Returns the alarms it newly raised.
 */
export async function syncStockAlerts(orgId: string, now: Date = new Date()): Promise<Raised[]> {
  const [items, open] = await Promise.all([
    db
      .select({
        entityId: inventoryItems.entityId,
        name: entities.name,
        quantity: inventoryItems.quantity,
        unit: inventoryItems.unit,
        minThreshold: inventoryItems.minThreshold,
        zeroPoint: inventoryItems.zeroPoint,
        expiresAt: inventoryItems.expiresAt,
        hasMovements: hasMovements(),
      })
      .from(inventoryItems)
      .innerJoin(entities, eq(inventoryItems.entityId, entities.id))
      .where(and(eq(inventoryItems.organizationId, orgId), isNull(entities.deletedAt))),
    db
      .select({ id: notifications.id, entityId: notifications.entityId, kind: notifications.kind })
      .from(notifications)
      .where(
        and(
          eq(notifications.organizationId, orgId),
          isNull(notifications.resolvedAt),
          // Request notices live and die with their request, not the stock.
          inArray(notifications.kind, [...STOCK_ALERT_KINDS])
        )
      ),
  ]);

  const wanted = new Map<string, { entityId: string; kind: string; message: string }>();
  for (const item of items) {
    for (const alert of evaluateStock(item, now)) {
      wanted.set(`${item.entityId}:${alert.kind}`, { entityId: item.entityId, ...alert });
    }
  }
  const openKeys = new Set(open.map((n) => `${n.entityId}:${n.kind}`));


  // Resolved: the condition stopped (restocked, re-dated, or the record was
  // deleted, which drops it from `items`).
  const stale = open.filter((n) => !wanted.has(`${n.entityId}:${n.kind}`)).map((n) => n.id);
  if (stale.length > 0) {
    await db
      .update(notifications)
      .set({ resolvedAt: now })
      .where(and(eq(notifications.organizationId, orgId), inArray(notifications.id, stale)));
  }

  const fresh = [...wanted.entries()]
    .filter(([key]) => !openKeys.has(key))
    .map(([, a]) => ({
      organizationId: orgId,
      entityId: a.entityId,
      kind: a.kind as (typeof notifications.$inferInsert)["kind"],
      message: a.message,
      createdAt: now,
    }));
  if (fresh.length === 0) return [];

  // The partial unique index makes a concurrent evaluation a no-op rather than
  // a duplicate; only rows this call actually inserted come back.
  const inserted = await db
    .insert(notifications)
    .values(fresh)
    .onConflictDoNothing()
    .returning({
      id: notifications.id,
      entityId: notifications.entityId,
      kind: notifications.kind,
      message: notifications.message,
    });
  return inserted.map((r) => ({ ...r, entityId: r.entityId! }));
}

/** Sync, then email whoever looks after stock about anything new. */
export async function syncAndNotify(orgId: string) {
  const raised = await syncStockAlerts(orgId);
  if (raised.length > 0) await emailAlarms(orgId, raised);
  return raised;
}

/** Every lab with stock to watch — for the daily scheduled run. */
export async function syncAllOrgs() {
  const orgs = await db
    .selectDistinct({ id: inventoryItems.organizationId })
    .from(inventoryItems);
  let raised = 0;
  for (const org of orgs) {
    raised += (await syncAndNotify(org.id)).length;
  }
  return { orgs: orgs.length, raised };
}

/** Email the people who look after stock about newly raised alarms. */
export async function emailAlarms(orgId: string, raised: Raised[]) {
  const [lab] = await db
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, orgId))
    .limit(1);

  const recipients = await db
    .select({ userId: user.id, email: user.email })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(and(eq(member.organizationId, orgId), inArray(member.role, EMAILED_ROLES)));
  if (recipients.length === 0) return;

  // Respect project confinement: a member restricted to projects only hears
  // about records they could open.
  const [scopes, records] = await Promise.all([
    db
      .select({ userId: projectMembers.userId, projectId: projectMembers.projectId })
      .from(projectMembers)
      .where(eq(projectMembers.organizationId, orgId)),
    db
      .select({
        id: entities.id,
        displayId: entities.displayId,
        projectId: entities.projectId,
        typeSlug: entityTypes.slug,
      })
      .from(entities)
      .innerJoin(entityTypes, eq(entities.entityTypeId, entityTypes.id))
      .where(inArray(entities.id, [...new Set(raised.map((r) => r.entityId))])),
  ]);
  const byId = new Map(records.map((r) => [r.id, r]));
  const root = baseUrl();

  await Promise.all(
    recipients.map(async (person) => {
      const confined = scopes.filter((s) => s.userId === person.userId).map((s) => s.projectId);
      const theirs = raised.filter((r) => {
        const rec = byId.get(r.entityId);
        return (
          rec &&
          (confined.length === 0 || rec.projectId === null || confined.includes(rec.projectId))
        );
      });
      if (theirs.length === 0) return;

      const lines = theirs
        .map((r) => {
          const rec = byId.get(r.entityId)!;
          const label = en.alerts.kinds[r.kind as keyof typeof en.alerts.kinds];
          return `<li><strong>${escapeHtml(label)}:</strong> <a href="${root}/t/${rec.typeSlug}/${rec.displayId}">${escapeHtml(r.message)}</a></li>`;
        })
        .join("");
      const subject =
        theirs.length === 1
          ? `Stock alarm: ${theirs[0].message}`
          : `${theirs.length} stock alarms in ${lab?.name ?? "your lab"}`;
      await sendEmail(
        person.email,
        subject,
        `<p>New stock alarms in ${escapeHtml(lab?.name ?? "your lab")}:</p><ul>${lines}</ul><p><a href="${root}/notifications">Open the notification center</a></p>`
      );
    })
  );
}

/**
 * What this person may see: stock alarms on records inside their projects, and
 * request notices addressed to them.
 */
function visibleTo(userId: string, projectIds: string[]) {
  return and(
    or(isNull(notifications.recipientId), eq(notifications.recipientId, userId)),
    // Request notices have no record, so the project rule only bites on alarms.
    or(isNull(notifications.entityId), projectScope(projectIds))
  );
}

/** Alarms the person can see, newest first, with whether they've read each. */
export async function listNotifications(
  orgId: string,
  userId: string,
  projectIds: string[],
  opts: { open?: boolean; limit?: number } = {}
) {
  return db
    .select({
      id: notifications.id,
      kind: notifications.kind,
      message: notifications.message,
      createdAt: notifications.createdAt,
      resolvedAt: notifications.resolvedAt,
      displayId: entities.displayId,
      entityName: entities.name,
      typeSlug: entityTypes.slug,
      requestId: notifications.requestId,
      requestTitle: biobankRequests.title,
      requestStatus: biobankRequests.status,
      read: sql<boolean>`${notificationReads.userId} IS NOT NULL`,
      // The item as it stands, so the alarm can be worded in the reader's language.
      stock: {
        quantity: inventoryItems.quantity,
        unit: inventoryItems.unit,
        minThreshold: inventoryItems.minThreshold,
        zeroPoint: inventoryItems.zeroPoint,
        expiresAt: inventoryItems.expiresAt,
      },
    })
    .from(notifications)
    .leftJoin(entities, eq(notifications.entityId, entities.id))
    .leftJoin(entityTypes, eq(entities.entityTypeId, entityTypes.id))
    .leftJoin(inventoryItems, eq(inventoryItems.entityId, notifications.entityId))
    .leftJoin(biobankRequests, eq(biobankRequests.id, notifications.requestId))
    .leftJoin(
      notificationReads,
      and(
        eq(notificationReads.notificationId, notifications.id),
        eq(notificationReads.userId, userId)
      )
    )
    .where(
      and(
        eq(notifications.organizationId, orgId),
        opts.open === undefined
          ? undefined
          : opts.open
            ? isNull(notifications.resolvedAt)
            : isNotNull(notifications.resolvedAt),
        visibleTo(userId, projectIds)
      )
    )
    .orderBy(desc(notifications.createdAt))
    .limit(opts.limit ?? 200);
}

/** Open alarms this person hasn't read — the number on the bell. */
export async function countUnread(orgId: string, userId: string, projectIds: string[]) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .leftJoin(entities, eq(notifications.entityId, entities.id))
    .leftJoin(
      notificationReads,
      and(
        eq(notificationReads.notificationId, notifications.id),
        eq(notificationReads.userId, userId)
      )
    )
    .where(
      and(
        eq(notifications.organizationId, orgId),
        isNull(notifications.resolvedAt),
        isNull(notificationReads.userId),
        visibleTo(userId, projectIds)
      )
    );
  return row?.n ?? 0;
}

/** Mark some alarms read, or every one this person can see when `ids` is omitted. */
export async function markRead(
  orgId: string,
  userId: string,
  projectIds: string[],
  ids?: string[]
) {
  const visible = await db
    .select({ id: notifications.id })
    .from(notifications)
    .leftJoin(entities, eq(notifications.entityId, entities.id))
    .where(
      and(
        eq(notifications.organizationId, orgId),
        ids ? inArray(notifications.id, ids) : undefined,
        visibleTo(userId, projectIds)
      )
    );
  if (visible.length === 0) return;
  await db
    .insert(notificationReads)
    .values(visible.map((n) => ({ notificationId: n.id, userId })))
    .onConflictDoNothing();
}

type Listed = Awaited<ReturnType<typeof listNotifications>>[number];

/**
 * An alarm in the reader's language. Open alarms are re-worded from the item
 * as it stands; resolved ones only name what and which, since the numbers
 * they were raised with have moved on.
 */
export function describeNotification(n: Listed, t: T): string {
  const kind = t(`alerts.kinds.${n.kind}`);
  if (isRequestNotice(n.kind)) {
    const title = n.requestTitle ?? "";
    if (n.kind === "request_update") {
      return n.requestStatus
        ? t("alerts.request.update", { title, status: t(`biobank.statuses.${n.requestStatus}`) })
        : n.message;
    }
    return t(`alerts.request.${n.kind === "request_approval" ? "approval" : "new"}`, { title });
  }
  const name = n.entityName ?? "";
  if (n.resolvedAt || !n.stock || n.stock.quantity === null || n.stock.unit === null) {
    return t.locale === "en" ? n.message : t("alerts.resolvedLine", { kind, name });
  }
  const match = evaluateStock(
    {
      name,
      quantity: n.stock.quantity,
      unit: n.stock.unit,
      minThreshold: n.stock.minThreshold,
      zeroPoint: n.stock.zeroPoint ?? "0",
      expiresAt: n.stock.expiresAt,
    },
    new Date(),
    t
  ).find((a) => a.kind === n.kind);
  return match?.message ?? t("alerts.resolvedLine", { kind, name });
}

const REQUEST_KINDS = new Set<string>(["request_approval", "request_new", "request_update"]);
export function isRequestNotice(kind: string): kind is RequestNoticeKind {
  return REQUEST_KINDS.has(kind);
}

/** Where a notification takes you. */
export function notificationHref(n: Pick<Listed, "kind" | "typeSlug" | "displayId" | "requestId">) {
  if (isRequestNotice(n.kind)) return `/biobank${n.requestId ? `#request-${n.requestId}` : ""}`;
  return `/t/${n.typeSlug}/${n.displayId}`;
}

/** Members of the lab whose role carries `capability`. */
export async function membersWho(orgId: string, capability: Capability, tx: Tx | typeof db = db) {
  const rows = await tx
    .select({ userId: user.id, email: user.email, name: user.name, role: member.role })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(eq(member.organizationId, orgId));
  // Custom roles grant whatever the lab gave them, so look those up too.
  const custom = await tx
    .select({ id: customRoles.id, capabilities: customRoles.capabilities })
    .from(customRoles)
    .where(eq(customRoles.organizationId, orgId));
  const grants = new Map(custom.map((c) => [`${CUSTOM_PREFIX}${c.id}`, cleanCapabilities(c.capabilities)]));
  return rows.filter((r) =>
    grants.has(r.role) ? grants.get(r.role)!.includes(capability) : can(r.role, capability)
  );
}

/**
 * Bring a request's notices in line with where it now stands: close the ones
 * that have been acted on, and address new ones to whoever must act next.
 * Runs inside the status change's transaction so the two never disagree.
 */
export async function noticeRequest(
  tx: Tx,
  orgId: string,
  request: { id: string; title: string; status: string; requestedBy: string | null },
  actorId: string
) {
  const now = new Date();
  const { status } = request;
  const closed = ["collected", "cancelled", "rejected", "declined"].includes(status);

  // Whatever asked for the step just taken has been answered.
  const settled: RequestNoticeKind[] = [];
  if (status !== "requested") settled.push("request_approval");
  if (status !== "approved") settled.push("request_new");
  const willUpdate =
    request.requestedBy !== null &&
    request.requestedBy !== actorId &&
    ["approved", "rejected", "ready", "declined"].includes(status);
  if (closed || willUpdate) settled.push("request_update");
  await tx
    .update(notifications)
    .set({ resolvedAt: now })
    .where(
      and(
        eq(notifications.requestId, request.id),
        isNull(notifications.resolvedAt),
        inArray(notifications.kind, settled)
      )
    );

  const send = async (kind: RequestNoticeKind, recipients: string[], message: string) => {
    const to = [...new Set(recipients)].filter((id) => id !== actorId);
    if (to.length === 0) return;
    await tx.insert(notifications).values(
      to.map((recipientId) => ({
        organizationId: orgId,
        requestId: request.id,
        recipientId,
        kind,
        message,
        createdAt: now,
      }))
    );
  };

  if (status === "requested") {
    const approvers = await membersWho(orgId, "biobank:approve", tx);
    await send(
      "request_approval",
      approvers.map((a) => a.userId),
      en.alerts.request.approval.replace("{title}", request.title)
    );
  } else if (status === "approved") {
    const biobank = await membersWho(orgId, "biobank:manage", tx);
    await send(
      "request_new",
      biobank.map((b) => b.userId),
      en.alerts.request.new.replace("{title}", request.title)
    );
  }
  if (willUpdate) {
    await send(
      "request_update",
      [request.requestedBy!],
      en.alerts.request.update
        .replace("{title}", request.title)
        .replace("{status}", en.biobank.statuses[status as keyof typeof en.biobank.statuses])
    );
  }
}
