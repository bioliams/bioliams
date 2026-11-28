import "server-only";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, type Tx } from "@/db";
import {
  biobankRequests,
  biobankRequestItems,
  entities,
  entityTypes,
  inventoryItems,
  locations,
  organization,
  user,
} from "@/db/schema";
import { logAudit } from "@/lib/audit";
import { ServiceError } from "@/lib/service-error";
import {
  allowedNext,
  moveMadeAs,
  needsResponse,
  STATUS_LABELS,
  takesStock,
  type BiobankStatus,
  type Hat,
} from "@/lib/biobank-flow";
import { escapeHtml, sendEmail } from "@/lib/email";
import { baseUrl } from "@/lib/auth";
import { wellLabel } from "@/lib/well";
import { projectScope } from "./projects";
import { consumeInTx } from "./inventory";
import { membersWho, noticeRequest } from "./notifications";

const handler = alias(user, "handler");
const approver = alias(user, "approver");

export async function listBiobankRequests(orgId: string) {
  const rows = await db
    .select({
      request: biobankRequests,
      enteredByName: user.name,
      handlerName: handler.name,
      approverName: approver.name,
    })
    .from(biobankRequests)
    .leftJoin(user, eq(biobankRequests.requestedBy, user.id))
    .leftJoin(handler, eq(biobankRequests.handledBy, handler.id))
    .leftJoin(approver, eq(biobankRequests.approvedBy, approver.id))
    .where(eq(biobankRequests.organizationId, orgId))
    .orderBy(desc(biobankRequests.createdAt))
    .limit(300);

  const ids = rows.map((r) => r.request.id);
  const items = ids.length
    ? await db
        .select({
          id: biobankRequestItems.id,
          requestId: biobankRequestItems.requestId,
          quantity: biobankRequestItems.quantity,
          takenQuantity: biobankRequestItems.takenQuantity,
          stockQuantity: inventoryItems.quantity,
          stockUnit: inventoryItems.unit,
          displayId: entities.displayId,
          name: entities.name,
          typeSlug: entityTypes.slug,
          locationName: locations.name,
          positionRow: entities.positionRow,
          positionCol: entities.positionCol,
          checkedOutBy: entities.checkedOutBy,
        })
        .from(biobankRequestItems)
        .innerJoin(entities, eq(biobankRequestItems.entityId, entities.id))
        .innerJoin(entityTypes, eq(entities.entityTypeId, entityTypes.id))
        .leftJoin(locations, eq(entities.locationId, locations.id))
        .leftJoin(inventoryItems, eq(inventoryItems.entityId, entities.id))
        .where(inArray(biobankRequestItems.requestId, ids))
    : [];

  const itemsFor = new Map<string, typeof items>();
  for (const item of items) {
    const list = itemsFor.get(item.requestId) ?? [];
    list.push(item);
    itemsFor.set(item.requestId, list);
  }

  return rows.map((r) => ({
    ...r,
    items: (itemsFor.get(r.request.id) ?? []).map((i) => ({
      id: i.id,
      quantity: i.quantity,
      takenQuantity: i.takenQuantity,
      // Null when the record's type doesn't track stock.
      stock: i.stockUnit != null ? { quantity: i.stockQuantity!, unit: i.stockUnit } : null,
      displayId: i.displayId,
      name: i.name,
      checkedOut: i.checkedOutBy !== null,
      href: `/t/${i.typeSlug}/${i.displayId}`,
      // The biobank's question is "where is it?" — answer it down to the well.
      where:
        i.locationName && i.positionRow != null && i.positionCol != null
          ? `${i.locationName} · ${wellLabel(i.positionRow, i.positionCol)}`
          : i.locationName,
    })),
  }));
}

export interface BiobankRequestInput {
  title: string;
  /** Who it's for, as typed; defaults to the person entering it. */
  requesterName?: string | null;
  details?: string | null;
  neededBy?: string | null; // yyyy-mm-dd
  /**
   * Specific records being asked for, by display ID (e.g. SMP-000012), with
   * how much of each when the record tracks stock.
   */
  items?: { displayId: string; quantity?: string | null }[];
}

function parseAmount(raw: string | null | undefined): string | null {
  const text = raw?.trim();
  if (!text) return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n <= 0) return "invalid";
  return text;
}

export async function createBiobankRequest(
  orgId: string,
  actorId: string,
  projectIds: string[],
  input: BiobankRequestInput
) {
  const title = input.title?.trim();
  if (!title) throw new ServiceError("What do you need?", 400, { title: "Say what you need" });

  let neededBy: Date | null = null;
  if (input.neededBy) {
    neededBy = new Date(`${input.neededBy}T00:00:00Z`);
    if (Number.isNaN(neededBy.getTime())) {
      throw new ServiceError("Validation failed", 400, { neededBy: "Not a valid date" });
    }
  }

  const amounts = new Map<string, string | null>();
  for (const item of input.items ?? []) {
    const displayId = item.displayId?.trim();
    if (!displayId) continue;
    const amount = parseAmount(item.quantity);
    if (amount === "invalid") {
      throw new ServiceError("Validation failed", 400, {
        recordIds: `Amount for ${displayId} must be a number above zero`,
      });
    }
    amounts.set(displayId, amount);
  }
  const wanted = [...amounts.keys()];
  if (wanted.length > 200) {
    throw new ServiceError("Validation failed", 400, { recordIds: "At most 200 records per request" });
  }

  return db.transaction(async (tx) => {
    let found: { id: string; displayId: string; unit: string | null }[] = [];
    if (wanted.length) {
      const scope = projectScope(projectIds);
      found = await tx
        .select({ id: entities.id, displayId: entities.displayId, unit: inventoryItems.unit })
        .from(entities)
        .leftJoin(inventoryItems, eq(inventoryItems.entityId, entities.id))
        .where(
          and(
            eq(entities.organizationId, orgId),
            inArray(entities.displayId, wanted),
            isNull(entities.deletedAt),
            ...(scope ? [scope] : [])
          )
        );
      const missing = wanted.filter((d) => !found.some((f) => f.displayId === d));
      if (missing.length) {
        throw new ServiceError("Validation failed", 400, {
          recordIds: `Not found: ${missing.join(", ")}`,
        });
      }
      const untracked = found.filter((f) => amounts.get(f.displayId) && f.unit == null);
      if (untracked.length) {
        throw new ServiceError("Validation failed", 400, {
          recordIds: `${untracked.map((f) => f.displayId).join(", ")} doesn't track stock, so it can't take an amount`,
        });
      }
    }

    const [row] = await tx
      .insert(biobankRequests)
      .values({
        organizationId: orgId,
        title,
        details: input.details?.trim() || null,
        neededBy,
        requesterName: input.requesterName?.trim() || null,
        requestedBy: actorId,
      })
      .returning();

    if (found.length) {
      await tx
        .insert(biobankRequestItems)
        .values(
          found.map((f) => ({ requestId: row.id, entityId: f.id, quantity: amounts.get(f.displayId) ?? null }))
        );
    }

    await logAudit(
      {
        orgId,
        actorId,
        action: "biobank.request",
        targetKind: "biobank_request",
        targetId: row.id,
        targetLabel: row.title,
        diff: {
          after: {
            records:
              found
                .map((f) => (amounts.get(f.displayId) ? `${f.displayId} (${amounts.get(f.displayId)} ${f.unit})` : f.displayId))
                .join(", ") || null,
            neededBy: input.neededBy || null,
            requester: row.requesterName,
          },
        },
      },
      tx
    );
    // Management hears about it straight away: nothing moves until they approve.
    await noticeRequest(tx, orgId, row, actorId);
    return row;
  }).then(async (row) => {
    await emailStaff(orgId, row, "biobank:approve", actorId);
    return row;
  });
}

/**
 * Move a request along. The caller says which hats the actor wears; the flow
 * rules decide what that permits, so a requester can never mark their own
 * request ready unless they also run the biobank.
 */
export async function setBiobankStatus(
  orgId: string,
  actor: { id: string; canManage: boolean; canApprove: boolean },
  id: string,
  to: BiobankStatus,
  response?: string | null,
  /**
   * When marking ready: how much to take from stock for each request item.
   * Omitted means "what was asked for". Items already taken are skipped, so
   * going back to processing and ready again never deducts twice.
   */
  take?: TakeEntry[]
) {
  const note = response?.trim() || null;
  if (needsResponse(to) && !note) {
    throw new ServiceError("Say why", 400, { response: "Give the requester a reason" });
  }

  const row = await db.transaction(async (tx) => {
    // Lock the row so two people clicking at once can't both move it.
    const [existing] = await tx
      .select()
      .from(biobankRequests)
      .where(and(eq(biobankRequests.organizationId, orgId), eq(biobankRequests.id, id)))
      .for("update")
      .limit(1);
    if (!existing) throw new ServiceError("Request not found", 404);

    const hats: Hat[] = [];
    if (actor.canApprove) hats.push("approver");
    if (actor.canManage) hats.push("biobank");
    if (existing.requestedBy === actor.id) hats.push("requester");
    if (!allowedNext(existing.status, hats).includes(to)) {
      throw new ServiceError(
        `You can't move a ${STATUS_LABELS[existing.status].toLowerCase()} request to ${STATUS_LABELS[to].toLowerCase()}`,
        403
      );
    }

    const as = moveMadeAs(existing.status, to, hats);
    const byApprover = as === "approver";
    const byBiobank = as === "biobank";
    const now = new Date();

    const taken: string[] = [];
    if (takesStock(to)) {
      // Only the biobank chooses amounts; a requester confirming pickup takes
      // what was asked for.
      taken.push(
        ...(await takeFromStock(tx, orgId, actor.id, existing, byBiobank ? take : undefined, now))
      );
    }
    if (to === "collected") {
      taken.push(...(await handOver(tx, orgId, actor.id, existing, now)));
    }
    const [updated] = await tx
      .update(biobankRequests)
      .set({
        status: to,
        updatedAt: now,
        ...(byBiobank ? { handledBy: actor.id } : {}),
        // Keep the last thing the biobank said unless they say something new.
        ...(note !== null && byBiobank ? { response: note } : {}),
        ...(byApprover
          ? {
              approvedBy: to === "requested" ? null : actor.id,
              approvedAt: to === "requested" ? null : now,
              approvalNote: to === "requested" ? null : note,
            }
          : {}),
        ...(to === "ready" ? { readyAt: now } : {}),
        ...(to === "collected" ? { collectedAt: now } : {}),
        ...(to === "requested" || to === "processing" ? { readyAt: null } : {}),
      })
      .where(eq(biobankRequests.id, id))
      .returning();

    await logAudit(
      {
        orgId,
        actorId: actor.id,
        action: `biobank.${to}`,
        targetKind: "biobank_request",
        targetId: id,
        targetLabel: updated.title,
        diff: {
          before: { status: existing.status },
          after: { status: to, ...(note ? { note } : {}) },
          ...(taken.length ? { takenFromStock: taken.join(", ") } : {}),
        },
      },
      tx
    );
    await noticeRequest(tx, orgId, updated, actor.id);
    return { updated, existing };
  });

  // After commit: email whoever has to act next.
  const { updated } = row;
  if (to === "requested") await emailStaff(orgId, updated, "biobank:approve", actor.id);
  if (to === "approved") await emailStaff(orgId, updated, "biobank:manage", actor.id);
  if (
    (to === "ready" || to === "declined" || to === "approved" || to === "rejected") &&
    updated.requestedBy &&
    updated.requestedBy !== actor.id
  ) {
    const said = to === "approved" || to === "rejected" ? updated.approvalNote : updated.response;
    await notifyRequester(orgId, updated.requestedBy, updated.title, to, said);
  }
  return updated;
}

/**
 * The samples leave with the requester. Records that don't track stock (one
 * record is one tube) can't be "deducted", so they're checked out to the
 * requester instead: off the shelf, with a name against them, until checked
 * back in.
 */
async function handOver(
  tx: Tx,
  orgId: string,
  actorId: string,
  request: typeof biobankRequests.$inferSelect,
  now: Date
) {
  const holder = request.requestedBy ?? actorId;
  const rows = await tx
    .select({ entityId: entities.id, displayId: entities.displayId, checkedOutBy: entities.checkedOutBy })
    .from(biobankRequestItems)
    .innerJoin(entities, eq(biobankRequestItems.entityId, entities.id))
    .leftJoin(inventoryItems, eq(inventoryItems.entityId, entities.id))
    .where(
      and(
        eq(biobankRequestItems.requestId, request.id),
        isNull(inventoryItems.id),
        isNull(entities.deletedAt)
      )
    );
  const out = rows.filter((r) => r.checkedOutBy === null);
  if (out.length === 0) return [];
  await tx
    .update(entities)
    .set({ checkedOutBy: holder, checkedOutAt: now, checkedOutQuantity: null, updatedAt: now })
    .where(inArray(entities.id, out.map((r) => r.entityId)));
  await tx
    .update(biobankRequestItems)
    .set({ takenAt: now })
    .where(
      and(
        eq(biobankRequestItems.requestId, request.id),
        inArray(biobankRequestItems.entityId, out.map((r) => r.entityId))
      )
    );
  return out.map((r) => `${r.displayId} handed over`);
}

/** Email the people whose role makes them act on a request next. */
async function emailStaff(
  orgId: string,
  request: { title: string; requesterName: string | null; requestedBy: string | null; details: string | null },
  capability: "biobank:approve" | "biobank:manage",
  actorId: string
) {
  const [staff, [lab], [entered]] = await Promise.all([
    membersWho(orgId, capability),
    db.select({ name: organization.name }).from(organization).where(eq(organization.id, orgId)).limit(1),
    request.requestedBy
      ? db.select({ name: user.name }).from(user).where(eq(user.id, request.requestedBy)).limit(1)
      : Promise.resolve([] as { name: string }[]),
  ]);
  const to = staff.filter((s) => s.userId !== actorId && s.email);
  if (to.length === 0) return;
  const who = escapeHtml(request.requesterName || entered?.name || "Someone");
  const title = escapeHtml(request.title);
  const labName = escapeHtml(lab?.name ?? "your lab");
  const approving = capability === "biobank:approve";
  const subject = approving
    ? `Biobank request to approve: ${request.title}`
    : `Approved biobank request to prepare: ${request.title}`;
  const lead = approving
    ? `${who} asked the biobank in ${labName} for <strong>${title}</strong>. It needs approval before the biobank can prepare it.`
    : `<strong>${title}</strong> for ${who} in ${labName} was approved and is ready for the biobank to prepare.`;
  const details = request.details ? `<p>${escapeHtml(request.details)}</p>` : "";
  await Promise.all(
    to.map((person) =>
      sendEmail(
        person.email,
        subject,
        `<p>${lead}</p>${details}<p><a href="${baseUrl()}/biobank">Open biobank requests</a></p>`
      )
    )
  );
}

/**
 * One line of "take from stock": either an item already on the request
 * (`itemId`), or any stock-tracked record the biobank adds while pulling it
 * (`entityId`) — requests are often free text, so the biobank decides what
 * actually comes off the shelf.
 */
export type TakeEntry = { itemId?: string; entityId?: string; amount: string | null };

async function takeFromStock(
  tx: Tx,
  orgId: string,
  actorId: string,
  request: typeof biobankRequests.$inferSelect,
  take: TakeEntry[] | undefined,
  now: Date
) {
  const loadItems = () => tx
    .select({
      id: biobankRequestItems.id,
      entityId: biobankRequestItems.entityId,
      quantity: biobankRequestItems.quantity,
      takenAt: biobankRequestItems.takenAt,
      displayId: entities.displayId,
      unit: inventoryItems.unit,
    })
    .from(biobankRequestItems)
    .innerJoin(entities, eq(biobankRequestItems.entityId, entities.id))
    .leftJoin(inventoryItems, eq(inventoryItems.entityId, entities.id))
    .where(eq(biobankRequestItems.requestId, request.id));
  let items = await loadItems();

  // Records the biobank added: attach them to the request first, so what was
  // handed over is on record alongside what was asked for.
  const extras = (take ?? []).filter((t) => !t.itemId && t.entityId);
  if (extras.length) {
    const wanted = [...new Set(extras.map((t) => t.entityId!))].filter(
      (id) => !items.some((i) => i.entityId === id)
    );
    if (wanted.length) {
      const found = await tx
        .select({ id: entities.id })
        .from(entities)
        .innerJoin(inventoryItems, eq(inventoryItems.entityId, entities.id))
        .where(and(eq(entities.organizationId, orgId), inArray(entities.id, wanted), isNull(entities.deletedAt)));
      if (found.length !== wanted.length) {
        throw new ServiceError("One of those items doesn't track stock, or no longer exists", 400);
      }
      await tx
        .insert(biobankRequestItems)
        .values(found.map((f) => ({ requestId: request.id, entityId: f.id })));
      items = await loadItems();
    }
  }

  // Everything keyed by request item from here on.
  const asked = take
    ? new Map(
        take.map((t) => [
          t.itemId ?? items.find((i) => i.entityId === t.entityId)?.id ?? "",
          t.amount,
        ])
      )
    : null;
  for (const itemId of asked?.keys() ?? []) {
    if (!items.some((i) => i.id === itemId)) throw new ServiceError("That item isn't part of this request", 400);
  }

  let who = "";
  if (request.requestedBy) {
    const [requester] = await tx.select({ name: user.name }).from(user).where(eq(user.id, request.requestedBy));
    if (requester?.name) who = ` (for ${requester.name})`;
  }
  const note = `Biobank request: ${request.title}${who}`;

  const done: string[] = [];
  for (const item of items) {
    if (item.takenAt || item.unit == null) continue; // already taken, or no stock to take from
    const raw = asked ? asked.get(item.id) ?? null : item.quantity;
    const amount = parseAmount(raw);
    if (amount === "invalid") {
      throw new ServiceError("Validation failed", 400, {
        take: `Amount for ${item.displayId} must be a number above zero`,
      });
    }
    if (!amount) continue;
    // Same deduction as "Use stock": refuses to go below zero, and the whole
    // status change rolls back with it.
    await consumeInTx(tx, orgId, actorId, item.entityId, amount, note);
    await tx
      .update(biobankRequestItems)
      .set({ takenQuantity: amount, takenAt: now })
      .where(eq(biobankRequestItems.id, item.id));
    done.push(`${item.displayId} ${amount} ${item.unit}`);
  }
  return done;
}

async function notifyRequester(
  orgId: string,
  userId: string,
  title: string,
  status: "ready" | "declined" | "approved" | "rejected",
  response: string | null
) {
  const [[person], [lab]] = await Promise.all([
    db.select({ email: user.email, name: user.name }).from(user).where(eq(user.id, userId)).limit(1),
    db.select({ name: organization.name }).from(organization).where(eq(organization.id, orgId)).limit(1),
  ]);
  if (!person?.email) return;

  const safeTitle = escapeHtml(title);
  const from = status === "approved" || status === "rejected" ? "From management" : "From the biobank";
  const note = response ? `<p><strong>${from}:</strong> ${escapeHtml(response)}</p>` : "";
  const link = `${baseUrl()}/biobank`;
  const labName = escapeHtml(lab?.name ?? "your lab");
  const subject = {
    ready: `Ready for pickup: ${title}`,
    declined: `Biobank request declined: ${title}`,
    approved: `Biobank request approved: ${title}`,
    rejected: `Biobank request rejected: ${title}`,
  }[status];
  const lead = {
    ready: `Your biobank request <strong>${safeTitle}</strong> in ${labName} is ready to be picked up.`,
    declined: `Your biobank request <strong>${safeTitle}</strong> in ${labName} was declined.`,
    approved: `Your biobank request <strong>${safeTitle}</strong> in ${labName} was approved; the biobank will prepare it.`,
    rejected: `Your biobank request <strong>${safeTitle}</strong> in ${labName} was not approved.`,
  }[status];

  await sendEmail(
    person.email,
    subject,
    `<p>${lead}</p>${note}<p><a href="${link}">Open biobank requests</a></p>`
  );
}
