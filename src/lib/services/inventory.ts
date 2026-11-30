import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import {
  inventoryItems,
  inventoryEvents,
  entities,
  entityTypes,
  locations,
  user,
} from "@/db/schema";
import { logAudit } from "@/lib/audit";
import { createEntity, ServiceError } from "./entities";
import { formatExpiryDate, parseExpiryDate } from "@/lib/stock-alerts";
import { wellLabel } from "@/lib/well";

/** Whether any stock movement was ever recorded against the item. */
export const hasMovements = () =>
  sql<boolean>`exists (select 1 from ${inventoryEvents} where ${inventoryEvents.entityId} = ${inventoryItems.entityId})`;

/**
 * SQL twin of `evaluateStock`'s level check: low, or out at the zero point —
 * but only for items that ever held stock, so records registered at the
 * default 0 and never counted don't read as "run out".
 */
export const needsRestock = () =>
  sql`((${inventoryItems.quantity} > 0 OR ${hasMovements()}) AND (${inventoryItems.quantity} <= ${inventoryItems.zeroPoint} OR (${inventoryItems.minThreshold} IS NOT NULL AND ${inventoryItems.quantity} <= ${inventoryItems.minThreshold})))`;

export async function listInventory(orgId: string) {
  return db
    .select({
      item: inventoryItems,
      entity: entities,
      typeName: entityTypes.name,
      typeSlug: entityTypes.slug,
      locationName: locations.name,
      hasMovements: hasMovements(),
    })
    .from(inventoryItems)
    .innerJoin(entities, eq(inventoryItems.entityId, entities.id))
    .innerJoin(entityTypes, eq(entities.entityTypeId, entityTypes.id))
    .leftJoin(locations, eq(entities.locationId, locations.id))
    .where(and(eq(inventoryItems.organizationId, orgId), isNull(entities.deletedAt)))
    .orderBy(entities.name);
}

/** Items at or below their low-stock level, or out of stock at their zero point. */
export async function listLowStock(orgId: string) {
  return db
    .select({
      item: inventoryItems,
      entity: entities,
      typeSlug: entityTypes.slug,
    })
    .from(inventoryItems)
    .innerJoin(entities, eq(inventoryItems.entityId, entities.id))
    .innerJoin(entityTypes, eq(entities.entityTypeId, entityTypes.id))
    .where(
      and(
        eq(inventoryItems.organizationId, orgId),
        isNull(entities.deletedAt),
        needsRestock()
      )
    );
}

export async function entityHasMovements(orgId: string, entityId: string) {
  const [row] = await db
    .select({ id: inventoryEvents.id })
    .from(inventoryEvents)
    .where(and(eq(inventoryEvents.organizationId, orgId), eq(inventoryEvents.entityId, entityId)))
    .limit(1);
  return Boolean(row);
}

export async function getInventoryForEntity(orgId: string, entityId: string) {
  const rows = await db
    .select()
    .from(inventoryItems)
    .where(and(eq(inventoryItems.organizationId, orgId), eq(inventoryItems.entityId, entityId)))
    .limit(1);
  return rows[0] ?? null;
}

export interface StockSettingsInput {
  quantity?: string;
  unit?: string;
  minThreshold?: string | null;
  /** Out-of-stock level; blank means 0. */
  zeroPoint?: string | null;
  lot?: string | null;
  /** YYYY-MM-DD, or blank/null to clear. */
  expiresAt?: string | null;
}

/**
 * Validate the editable stock settings into a column patch. Only keys present
 * in the input appear in the result, so callers can update one field at a time.
 */
export function parseStockSettings(input: StockSettingsInput) {
  const patch: {
    quantity?: string;
    unit?: string;
    minThreshold?: string | null;
    zeroPoint?: string;
    lot?: string | null;
    expiresAt?: Date | null;
  } = {};
  const errors: Record<string, string> = {};

  const number = (key: string, raw: string, allowNegative = false) => {
    const n = Number(raw);
    if (!raw.trim() || !Number.isFinite(n) || (!allowNegative && n < 0)) {
      errors[key] = "Enter a number of zero or more";
      return null;
    }
    return raw.trim();
  };

  if (input.quantity !== undefined) {
    const v = number("quantity", input.quantity);
    if (v !== null) patch.quantity = v;
  }
  if (input.unit !== undefined) {
    if (!input.unit.trim()) errors.unit = "Give a unit";
    else patch.unit = input.unit.trim();
  }
  if (input.minThreshold !== undefined) {
    if (input.minThreshold === null || !input.minThreshold.trim()) patch.minThreshold = null;
    else {
      const v = number("minThreshold", input.minThreshold);
      if (v !== null) patch.minThreshold = v;
    }
  }
  if (input.zeroPoint !== undefined) {
    if (input.zeroPoint === null || !input.zeroPoint.trim()) patch.zeroPoint = "0";
    else {
      const v = number("zeroPoint", input.zeroPoint);
      if (v !== null) patch.zeroPoint = v;
    }
  }
  if (input.lot !== undefined) patch.lot = input.lot?.trim() || null;
  if (input.expiresAt !== undefined) {
    const d = parseExpiryDate(input.expiresAt);
    if (d && Number.isNaN(d.getTime())) errors.expiresAt = "Use a date like 2027-03-31";
    else patch.expiresAt = d;
  }

  if (Object.keys(errors).length > 0) {
    throw new ServiceError(Object.values(errors)[0], 400, errors);
  }
  return patch;
}

function stockSnapshot(row: typeof inventoryItems.$inferSelect) {
  return {
    quantity: row.quantity,
    unit: row.unit,
    minimum: row.minThreshold,
    zeroPoint: row.zeroPoint,
    lot: row.lot,
    expires: formatExpiryDate(row.expiresAt) || null,
  };
}

export async function updateInventory(
  orgId: string,
  actorId: string | null,
  entityId: string,
  input: StockSettingsInput
) {
  const before = await getInventoryForEntity(orgId, entityId);
  if (!before) throw new ServiceError("This record does not track inventory", 404);

  const patch: Record<string, unknown> = { updatedAt: new Date(), ...parseStockSettings(input) };

  const [row] = await db
    .update(inventoryItems)
    .set(patch)
    .where(and(eq(inventoryItems.organizationId, orgId), eq(inventoryItems.entityId, entityId)))
    .returning();

  // Label the entry with the record it belongs to; an id alone is unreadable
  // in the activity feed.
  const [entity] = await db
    .select({ displayId: entities.displayId, name: entities.name })
    .from(entities)
    .where(eq(entities.id, entityId))
    .limit(1);

  await logAudit({
    orgId,
    actorId,
    action: "inventory.update",
    targetKind: "inventory",
    targetId: entityId,
    targetLabel: entity ? `${entity.displayId} ${entity.name}` : undefined,
    diff: {
      before: stockSnapshot(before),
      after: stockSnapshot(row),
    },
  });

  // A hand-edited quantity is still a stock movement — record it so the history
  // on an item accounts for every change, not only the ones made through "Use".
  if (input.quantity !== undefined && row.quantity !== before.quantity) {
    await db.insert(inventoryEvents).values({
      organizationId: orgId,
      entityId,
      kind: "adjust",
      delta: sql`${row.quantity}::numeric - ${before.quantity}::numeric`,
      quantityAfter: row.quantity,
      unit: row.unit,
      actorId,
    });
    await settleStockStatus(db, orgId, actorId, entityId, row);
  }
  return row;
}

/**
 * Take stock off the shelf: decrement in one atomic statement, then record the
 * event. The `quantity >= amount` predicate lives in the UPDATE so two people
 * consuming the last of a reagent at the same moment can't drive it negative —
 * whoever loses the race matches no row and gets told what's actually left.
 */
export async function consumeInventory(
  orgId: string,
  actorId: string | null,
  entityId: string,
  amount: string
) {
  return consumeOne(db, orgId, actorId, entityId, amount);
}

/**
 * Use several items in one go — a protocol usually draws on more than one
 * reagent. All of it or none of it: one transaction, so a short item late in
 * the list can't leave the earlier ones already deducted.
 */
export async function consumeInventoryMany(
  orgId: string,
  actorId: string | null,
  entries: { entityId: string; amount: string }[]
) {
  if (entries.length === 0) throw new ServiceError("Nothing selected", 400);
  return db.transaction(async (tx) =>
    Promise.all(
      entries.map((e) => consumeOne(tx, orgId, actorId, e.entityId, e.amount))
    )
  );
}

/**
 * Deduct inside a caller's transaction — for flows like biobank pickups that
 * take stock as part of something bigger. `note` says what it was used for.
 */
export async function consumeInTx(
  tx: Tx,
  orgId: string,
  actorId: string | null,
  entityId: string,
  amount: string,
  note?: string | null
) {
  return consumeOne(tx, orgId, actorId, entityId, amount, note);
}

async function consumeOne(
  tx: Tx,
  orgId: string,
  actorId: string | null,
  entityId: string,
  amount: string,
  note?: string | null
) {
  const parsed = Number(amount);
  if (!amount.trim() || !Number.isFinite(parsed) || parsed <= 0) {
    throw new ServiceError("Enter an amount greater than zero", 400, {
      amount: "Enter an amount greater than zero",
    });
  }

  const [row] = await tx
    .update(inventoryItems)
    .set({
      // Subtract in Postgres so exact numerics stay exact; JS floats would
      // turn 0.3 - 0.1 into 0.19999999999999998 in the stock level.
      quantity: sql`${inventoryItems.quantity} - ${amount}::numeric`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(inventoryItems.organizationId, orgId),
        eq(inventoryItems.entityId, entityId),
        sql`${inventoryItems.quantity} >= ${amount}::numeric`
      )
    )
    .returning();

  const [entity] = await tx
    .select({ displayId: entities.displayId, name: entities.name })
    .from(entities)
    .where(and(eq(entities.organizationId, orgId), eq(entities.id, entityId)))
    .limit(1);

  if (!row) {
    const [existing] = await tx
      .select()
      .from(inventoryItems)
      .where(and(eq(inventoryItems.organizationId, orgId), eq(inventoryItems.entityId, entityId)))
      .limit(1);
    if (!existing) throw new ServiceError("This record does not track inventory", 404);
    // Name the item: in a batch the message is useless without it.
    throw new ServiceError(
      `Only ${existing.quantity} ${existing.unit} of ${entity?.name ?? "this item"} left — nothing was recorded`,
      400,
      { amount: `Only ${existing.quantity} ${existing.unit} available` }
    );
  }

  await tx.insert(inventoryEvents).values({
    organizationId: orgId,
    entityId,
    kind: "consume",
    delta: sql`-${amount}::numeric`,
    note: note ?? null,
    quantityAfter: row.quantity,
    unit: row.unit,
    actorId,
  });
  await settleStockStatus(tx, orgId, actorId, entityId, row);

  await logAudit(
    {
      orgId,
      actorId,
      action: "inventory.consume",
      targetKind: "inventory",
      targetId: entityId,
      targetLabel: entity ? `${entity.displayId} ${entity.name}` : undefined,
      diff: {
        used: `${amount} ${row.unit}`,
        remaining: `${row.quantity} ${row.unit}`,
        ...(note ? { note } : {}),
      },
    },
    tx
  );

  return {
    entityId,
    name: entity?.name ?? "",
    quantity: row.quantity,
    unit: row.unit,
  };
}

/**
 * Stock that leaves without being used: expired, contaminated, dropped.
 *
 * Kept apart from consumption because the two answer different questions —
 * "how fast do we get through Q5" should not include the vial that thawed.
 */
export async function discardInventory(
  orgId: string,
  actorId: string | null,
  entityId: string,
  amount: string,
  reason: string
) {
  if (!reason.trim()) {
    throw new ServiceError("Why is it being discarded?", 400, {
      reason: "Give a reason — an unexplained loss teaches nobody",
    });
  }
  return moveStock(orgId, actorId, entityId, `-${amount}`, "discard", reason);
}

/** Unused stock coming back to the shelf after a check-out or an over-draw. */
export async function returnInventory(
  orgId: string,
  actorId: string | null,
  entityId: string,
  amount: string,
  note?: string
) {
  return moveStock(orgId, actorId, entityId, amount, "return", note ?? null);
}

/**
 * Shared body for signed stock movements.
 *
 * `signed` is applied in Postgres, and the guard only bites when it would take
 * the level below zero — so returns and receipts can't be refused for being
 * "too much", while discards obey the same floor consumption does.
 */
async function moveStock(
  orgId: string,
  actorId: string | null,
  entityId: string,
  signed: string,
  kind: "discard" | "return",
  note: string | null
) {
  const magnitude = Math.abs(Number(signed));
  if (!Number.isFinite(magnitude) || magnitude <= 0) {
    throw new ServiceError("Enter an amount greater than zero", 400, {
      amount: "Enter an amount greater than zero",
    });
  }

  const [row] = await db
    .update(inventoryItems)
    .set({
      quantity: sql`${inventoryItems.quantity} + ${signed}::numeric`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(inventoryItems.organizationId, orgId),
        eq(inventoryItems.entityId, entityId),
        sql`${inventoryItems.quantity} + ${signed}::numeric >= 0`
      )
    )
    .returning();

  const [entity] = await db
    .select({ displayId: entities.displayId, name: entities.name })
    .from(entities)
    .where(and(eq(entities.organizationId, orgId), eq(entities.id, entityId)))
    .limit(1);

  if (!row) {
    const existing = await getInventoryForEntity(orgId, entityId);
    if (!existing) throw new ServiceError("This record does not track inventory", 404);
    throw new ServiceError(
      `Only ${existing.quantity} ${existing.unit} of ${entity?.name ?? "this item"} left`,
      400,
      { amount: `Only ${existing.quantity} ${existing.unit} available` }
    );
  }

  await db.insert(inventoryEvents).values({
    organizationId: orgId,
    entityId,
    kind,
    delta: sql`${signed}::numeric`,
    quantityAfter: row.quantity,
    unit: row.unit,
    note,
    actorId,
  });
  await settleStockStatus(db, orgId, actorId, entityId, row);

  await logAudit({
    orgId,
    actorId,
    action: `inventory.${kind}`,
    targetKind: "inventory",
    targetId: entityId,
    targetLabel: entity ? `${entity.displayId} ${entity.name}` : undefined,
    diff: {
      amount: `${Math.abs(Number(signed))} ${row.unit}`,
      remaining: `${row.quantity} ${row.unit}`,
      ...(note ? { reason: note } : {}),
    },
  });

  return { quantity: row.quantity, unit: row.unit };
}

/**
 * Move a record to another place, as a movement rather than a silent edit.
 *
 * Editing the location field already worked; what it couldn't do is tell you
 * later that the box moved between freezers on a Tuesday, which is exactly what
 * you want when a sample turns up somewhere unexpected.
 */
export async function transferEntity(
  orgId: string,
  actorId: string | null,
  entityId: string,
  toLocationId: string | null,
  note?: string
) {
  const [current] = await db
    .select({
      id: entities.id,
      displayId: entities.displayId,
      name: entities.name,
      locationId: entities.locationId,
    })
    .from(entities)
    .where(
      and(
        eq(entities.organizationId, orgId),
        eq(entities.id, entityId),
        isNull(entities.deletedAt)
      )
    )
    .limit(1);
  if (!current) throw new ServiceError("Record not found", 404);

  const names = await db
    .select({ id: locations.id, name: locations.name })
    .from(locations)
    .where(eq(locations.organizationId, orgId));
  const label = (id: string | null) =>
    id ? (names.find((l) => l.id === id)?.name ?? "elsewhere") : "no location";

  if (toLocationId && !names.some((l) => l.id === toLocationId)) {
    throw new ServiceError("That location is not in this lab", 404);
  }

  await db
    .update(entities)
    .set({
      locationId: toLocationId,
      // A new box means the old grid position is meaningless.
      positionRow: null,
      positionCol: null,
      updatedAt: new Date(),
    })
    .where(and(eq(entities.organizationId, orgId), eq(entities.id, entityId)));

  const movement = `${label(current.locationId)} → ${label(toLocationId)}`;
  const stock = await getInventoryForEntity(orgId, entityId);
  if (stock) {
    await db.insert(inventoryEvents).values({
      organizationId: orgId,
      entityId,
      kind: "transfer",
      delta: "0", // nothing was used; it is the same stock somewhere else
      quantityAfter: stock.quantity,
      unit: stock.unit,
      note: note ? `${movement} — ${note}` : movement,
      actorId,
    });
  }

  await logAudit({
    orgId,
    actorId,
    action: "entity.transfer",
    targetKind: "entity",
    targetId: entityId,
    targetLabel: `${current.displayId} ${current.name}`,
    diff: { moved: movement, ...(note ? { note } : {}) },
  });

  return { movement };
}

/**
 * Take a record off the shelf, or put it back.
 *
 * A tube on someone's bench is not lost, but it is not in the freezer either,
 * and "who has it" is the question that gets asked at 5pm. For stock-tracked
 * records the movement can carry an amount: what leaves with the check-out
 * comes off the level, and what comes back with the check-in goes on again —
 * so 5 mL out and 2 mL back leaves the 3 mL that was used accounted for.
 */
export async function setCustody(
  orgId: string,
  actorId: string | null,
  entityId: string,
  action: "checkout" | "checkin",
  note?: string,
  /** Optional amount, in the stock unit; blank means custody only. */
  amount?: string | null
) {
  const raw = amount?.trim() ?? "";
  if (raw && !(Number(raw) > 0 && Number.isFinite(Number(raw)))) {
    throw new ServiceError("Enter an amount greater than zero", 400, {
      amount: "Enter an amount greater than zero",
    });
  }

  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({
        displayId: entities.displayId,
        name: entities.name,
        checkedOutBy: entities.checkedOutBy,
        checkedOutQuantity: entities.checkedOutQuantity,
      })
      .from(entities)
      .where(
        and(
          eq(entities.organizationId, orgId),
          eq(entities.id, entityId),
          isNull(entities.deletedAt)
        )
      )
      .for("update")
      .limit(1);
    if (!current) throw new ServiceError("Record not found", 404);

    if (action === "checkout" && current.checkedOutBy && current.checkedOutBy !== actorId) {
      const [holder] = await tx
        .select({ name: user.name })
        .from(user)
        .where(eq(user.id, current.checkedOutBy))
        .limit(1);
      throw new ServiceError(
        `${holder?.name ?? "Someone else"} has this out already — ask them to check it back in`,
        400
      );
    }

    const [stock] = await tx
      .select()
      .from(inventoryItems)
      .where(and(eq(inventoryItems.organizationId, orgId), eq(inventoryItems.entityId, entityId)))
      .limit(1);
    if (raw && !stock) throw new ServiceError("This record does not track inventory", 404);

    let level = stock;
    if (raw && stock) {
      const signed = action === "checkout" ? `-${raw}` : raw;
      // Same floor as consumption: a check-out can't take more than is there.
      const [row] = await tx
        .update(inventoryItems)
        .set({ quantity: sql`${inventoryItems.quantity} + ${signed}::numeric`, updatedAt: new Date() })
        .where(
          and(
            eq(inventoryItems.organizationId, orgId),
            eq(inventoryItems.entityId, entityId),
            sql`${inventoryItems.quantity} + ${signed}::numeric >= 0`
          )
        )
        .returning();
      if (!row) {
        throw new ServiceError(
          `Only ${stock.quantity} ${stock.unit} of ${current.name} left — nothing was recorded`,
          400,
          { amount: `Only ${stock.quantity} ${stock.unit} available` }
        );
      }
      level = row;
    }

    // Adding to an existing check-out (same person) accumulates what's out.
    const outBefore = current.checkedOutBy ? Number(current.checkedOutQuantity ?? 0) : 0;
    await tx
      .update(entities)
      .set({
        checkedOutBy: action === "checkout" ? actorId : null,
        checkedOutAt: action === "checkout" ? new Date() : null,
        checkedOutQuantity:
          action === "checkout" && (raw || outBefore)
            ? String(outBefore + Number(raw || 0))
            : null,
        updatedAt: new Date(),
      })
      .where(and(eq(entities.organizationId, orgId), eq(entities.id, entityId)));

    if (level) {
      await tx.insert(inventoryEvents).values({
        organizationId: orgId,
        entityId,
        kind: action,
        delta: raw ? (action === "checkout" ? `-${raw}` : raw) : "0",
        quantityAfter: level.quantity,
        unit: level.unit,
        note: note ?? null,
        actorId,
      });
    }
    // Checked back in with nothing left of what went out: it was used up.
    // (Only when an amount went out, so custody-only check-ins of records
    // that were never counted don't read as empty.)
    if (action === "checkin" && level && (raw || outBefore > 0)) {
      await settleStockStatus(tx, orgId, actorId, entityId, level);
    }

    await logAudit(
      {
        orgId,
        actorId,
        action: `entity.${action}`,
        targetKind: "entity",
        targetId: entityId,
        targetLabel: `${current.displayId} ${current.name}`,
        diff:
          note || raw
            ? {
                ...(raw && level ? { amount: `${raw} ${level.unit}`, remaining: `${level.quantity} ${level.unit}` } : {}),
                ...(note ? { note } : {}),
              }
            : undefined,
      },
      tx
    );
    return level ? { quantity: level.quantity, unit: level.unit } : null;
  });
}

export interface AliquotGroup {
  /** How many vials go to this destination. */
  count: number;
  /** How much in each vial at this destination — portions need not be equal:
   *  300 mL can go to one freezer and 200 mL to another. */
  amountEach: string;
  locationId: string | null;
}

/**
 * Split a stock record into individually tracked aliquots.
 *
 * Each vial becomes its own record — its own display ID, its own location, its
 * own remaining volume — linked back to the parent through the existing lineage
 * field. That is what lets eight vials of Proteinase K sit in three different
 * freezers and still be one traceable batch, and it is the only model where a
 * barcode can mean a *particular* vial rather than "some of this reagent".
 *
 * Non-inventory parents (a blood draw split into aliquots) work too: there is
 * no stock to deduct, so only the child records are created.
 */
export async function splitIntoAliquots(
  orgId: string,
  actorId: string | null,
  parentId: string,
  input: { groups: AliquotGroup[] },
  /** What the nth vial is called, in the reader's language. */
  vialWord: (n: number) => string = (n) => `vial ${n}`
) {
  const groups = input.groups.filter((g) => g.count > 0);
  const totalVials = groups.reduce((sum, g) => sum + g.count, 0);
  if (totalVials === 0) throw new ServiceError("Choose how many aliquots to make", 400, {
    count: "Enter at least one aliquot",
  });
  if (!groups.every((g) => Number.isInteger(g.count))) {
    throw new ServiceError("Aliquot counts must be whole numbers", 400, {
      count: "Use whole numbers",
    });
  }
  // A full plate per split. Bigger asks once left a serverless function dead
  // mid-transaction, which parked an abandoned lock on the whole lab.
  if (totalVials > 96) {
    throw new ServiceError(
      "Split up to 96 aliquots at a time — run it twice for more",
      400,
      { count: "96 at most per split" }
    );
  }
  for (const g of groups) {
    const each = Number(g.amountEach);
    if (!g.amountEach.trim() || !Number.isFinite(each) || each <= 0) {
      throw new ServiceError("Enter how much goes into each aliquot", 400, {
        amountEach: "Enter an amount greater than zero",
      });
    }
  }
  // Sum in string-safe steps: portions may be fractional, so keep one total
  // computed once and reused for both the guard and the event.
  const totalAmount = groups.reduce((sum, g) => sum + g.count * Number(g.amountEach), 0);

  return db.transaction(async (tx) => {
    const [parent] = await tx
      .select({
        id: entities.id,
        name: entities.name,
        displayId: entities.displayId,
        data: entities.data,
        typeSlug: entityTypes.slug,
      })
      .from(entities)
      .innerJoin(entityTypes, eq(entities.entityTypeId, entityTypes.id))
      .where(
        and(
          eq(entities.organizationId, orgId),
          eq(entities.id, parentId),
          isNull(entities.deletedAt)
        )
      )
      .limit(1);
    if (!parent) throw new ServiceError("Record not found", 404);

    const [stock] = await tx
      .select()
      .from(inventoryItems)
      .where(and(eq(inventoryItems.organizationId, orgId), eq(inventoryItems.entityId, parentId)))
      .limit(1);

    let remaining: string | null = null;
    const unit = stock?.unit ?? "units";

    if (stock) {
      // Same guarded decrement as consumption: the split can't overdraw the
      // parent, and two people splitting at once can't both win.
      const [updated] = await tx
        .update(inventoryItems)
        .set({
          quantity: sql`${inventoryItems.quantity} - ${totalAmount}::numeric`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(inventoryItems.organizationId, orgId),
            eq(inventoryItems.entityId, parentId),
            sql`${inventoryItems.quantity} >= ${totalAmount}::numeric`
          )
        )
        .returning();

      if (!updated) {
        throw new ServiceError(
          `${totalAmount} ${stock.unit} across ${totalVials} aliquots is more than the ${stock.quantity} ${stock.unit} left of ${parent.name}`,
          400,
          { amountEach: `Only ${stock.quantity} ${stock.unit} available` }
        );
      }
      remaining = updated.quantity;

      await tx.insert(inventoryEvents).values({
        organizationId: orgId,
        entityId: parentId,
        kind: "split",
        delta: sql`-${totalAmount}::numeric`,
        quantityAfter: updated.quantity,
        unit: updated.unit,
        actorId,
      });
    }

    // Continue the numbering rather than restarting it, so a second split of
    // the same batch doesn't produce a second "vial 1".
    const [{ existing }] = await tx
      .select({ existing: sql<number>`count(*)::int` })
      .from(entities)
      .where(and(eq(entities.organizationId, orgId), eq(entities.parentId, parentId)));

    const created = [];
    let n = existing;
    for (const group of groups) {
      for (let i = 0; i < group.count; i++) {
        n += 1;
        const child = await createEntity(
          orgId,
          actorId,
          {
            typeSlug: parent.typeSlug,
            name: `${parent.name} ${vialWord(n)}`,
            data: parent.data,
            parentId,
            locationId: group.locationId,
            quantity: group.amountEach,
            unit,
            lot: stock?.lot ?? null,
            expiresAt: stock?.expiresAt ?? null,
          },
          tx
        );
        created.push(child);
      }
    }

    await logAudit(
      {
        orgId,
        actorId,
        action: "entity.split",
        targetKind: "entity",
        targetId: parentId,
        targetLabel: `${parent.displayId} ${parent.name}`,
        diff: {
          aliquots: totalVials,
          each: groups.map((g) => `${g.count} × ${g.amountEach} ${unit}`).join(", "),
          remaining: remaining === null ? undefined : `${remaining} ${unit}`,
        },
      },
      tx
    );

    return { created: created.length, remaining, unit };
  });
}

/** Most recent stock movements across the lab, for the usage feed. */
export async function listRecentUsage(orgId: string, limit = 8) {
  return db
    .select({
      event: inventoryEvents,
      entityName: entities.name,
      displayId: entities.displayId,
      typeSlug: entityTypes.slug,
      actorName: user.name,
    })
    .from(inventoryEvents)
    .innerJoin(entities, eq(inventoryEvents.entityId, entities.id))
    .innerJoin(entityTypes, eq(entities.entityTypeId, entityTypes.id))
    .leftJoin(user, eq(inventoryEvents.actorId, user.id))
    .where(eq(inventoryEvents.organizationId, orgId))
    .orderBy(desc(inventoryEvents.createdAt))
    .limit(limit);
}

/**
 * Keep a record's status and place in step with its stock level, after any
 * movement. Used up (at or below its zero point, after holding stock): it is
 * marked depleted and taken out of its box, so the well is free for the next
 * tube and the storage view only shows what is really there. Where it was is
 * kept in the audit entry. Back above zero (a return, a correction): it is
 * active again; it gets a new place when someone puts it back.
 */
export async function settleStockStatus(
  tx: Tx,
  orgId: string,
  actorId: string | null,
  entityId: string,
  level: { quantity: string; zeroPoint: string }
) {
  const [current] = await tx
    .select({
      displayId: entities.displayId,
      name: entities.name,
      status: entities.status,
      locationId: entities.locationId,
      positionRow: entities.positionRow,
      positionCol: entities.positionCol,
      locationName: locations.name,
    })
    .from(entities)
    .leftJoin(locations, eq(entities.locationId, locations.id))
    .where(and(eq(entities.organizationId, orgId), eq(entities.id, entityId)))
    .limit(1);
  if (!current) return;

  const empty = Number(level.quantity) <= Number(level.zeroPoint);
  if (empty) {
    if (current.status === "depleted" && !current.locationId) return;
    await tx
      .update(entities)
      .set({ status: "depleted", locationId: null, positionRow: null, positionCol: null, updatedAt: new Date() })
      .where(and(eq(entities.organizationId, orgId), eq(entities.id, entityId)));
    const well =
      current.positionRow != null && current.positionCol != null
        ? ` · ${wellLabel(current.positionRow, current.positionCol)}`
        : "";
    await logAudit(
      {
        orgId,
        actorId,
        action: "entity.depleted",
        targetKind: "entity",
        targetId: entityId,
        targetLabel: `${current.displayId} ${current.name}`,
        diff: current.locationName ? { from: `${current.locationName}${well}` } : undefined,
      },
      tx
    );
  } else if (current.status === "depleted") {
    await tx
      .update(entities)
      .set({ status: "active", updatedAt: new Date() })
      .where(and(eq(entities.organizationId, orgId), eq(entities.id, entityId)));
  }
}
