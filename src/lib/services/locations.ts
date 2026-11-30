import "server-only";
import { and, eq, inArray, isNull, ne, isNotNull, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { locations, entities, entityTypes } from "@/db/schema";
import { logAudit } from "@/lib/audit";
import { ServiceError } from "@/lib/service-error";
import { backupsAfterMain } from "@/lib/place-order";
import { MAX_GRID_COLS, MAX_GRID_ROWS, positionProblem } from "@/lib/well";

export type LocationKind = "site" | "room" | "freezer" | "shelf" | "rack" | "box";

export interface LocationNode {
  id: string;
  name: string;
  kind: LocationKind;
  parentId: string | null;
  gridRows: number | null;
  gridCols: number | null;
  /** In a backup freezer: the main-freezer place this one copies. */
  mirrorOfId: string | null;
  /** Records stored directly at this location. */
  itemCount: number;
  children: LocationNode[];
}

export async function listLocations(orgId: string) {
  return db
    .select()
    .from(locations)
    .where(eq(locations.organizationId, orgId))
    .orderBy(locations.name);
}

/** Build the storage hierarchy as a nested tree. */
export async function getLocationTree(orgId: string): Promise<LocationNode[]> {
  const rows = await listLocations(orgId);
  // One grouped count instead of a query per node.
  const counts = await db
    .select({ locationId: entities.locationId, n: sql<number>`count(*)::int` })
    .from(entities)
    .where(and(eq(entities.organizationId, orgId), isNull(entities.deletedAt)))
    .groupBy(entities.locationId);
  const countFor = new Map(counts.map((c) => [c.locationId, c.n]));

  const byId = new Map<string, LocationNode>();
  for (const r of rows) {
    byId.set(r.id, {
      id: r.id,
      name: r.name,
      kind: r.kind,
      parentId: r.parentId,
      gridRows: r.gridRows,
      gridCols: r.gridCols,
      mirrorOfId: r.mirrorOfId,
      itemCount: countFor.get(r.id) ?? 0,
      children: [],
    });
  }
  const roots: LocationNode[] = [];
  for (const node of byId.values()) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const order = (list: LocationNode[]): LocationNode[] =>
    backupsAfterMain(list).map((n) => ({ ...n, children: order(n.children) }));
  return order(roots);
}

export async function getLocation(orgId: string, id: string, tx: Tx = db) {
  const rows = await tx
    .select()
    .from(locations)
    .where(and(eq(locations.organizationId, orgId), eq(locations.id, id)))
    .limit(1);
  if (rows.length === 0) throw new ServiceError("Location not found", 404);
  return rows[0];
}

/** Breadcrumb from root down to the given location. */
export async function getLocationPath(orgId: string, id: string) {
  const all = await listLocations(orgId);
  const byId = new Map(all.map((l) => [l.id, l]));
  const path: typeof all = [];
  let current = byId.get(id);
  while (current) {
    path.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path;
}

export async function createLocation(
  orgId: string,
  actorId: string | null,
  input: { name: string; kind: LocationKind; parentId?: string | null; gridRows?: number | null; gridCols?: number | null }
) {
  if (!input.name?.trim()) throw new ServiceError("Validation failed", 400, { name: "Name is required" });
  if (input.parentId) await getLocation(orgId, input.parentId); // ensure same org
  const grid = gridFor(input.kind, input.gridRows, input.gridCols);
  const [row] = await db
    .insert(locations)
    .values({
      organizationId: orgId,
      name: input.name.trim(),
      kind: input.kind,
      parentId: input.parentId ?? null,
      gridRows: grid.rows,
      gridCols: grid.cols,
    })
    .returning();
  // A rack or box added to a freezer that has a backup gets its twin there too.
  if (row.parentId) {
    const parentTwin = await getTwin(orgId, row.parentId);
    if (parentTwin) {
      await db.insert(locations).values({
        organizationId: orgId,
        name: row.name,
        kind: row.kind,
        parentId: parentTwin.id,
        gridRows: row.gridRows,
        gridCols: row.gridCols,
        mirrorOfId: row.id,
      });
    }
  }
  await logAudit({
    orgId,
    actorId,
    action: "location.create",
    targetKind: "location",
    targetId: row.id,
    targetLabel: row.name,
  });
  return row;
}

/** The backup-freezer copy of a main-freezer place, if it has one. */
export async function getTwin(orgId: string, id: string, tx: Tx = db) {
  const rows = await tx
    .select()
    .from(locations)
    .where(and(eq(locations.organizationId, orgId), eq(locations.mirrorOfId, id)))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Make one freezer the backup of another: every sample registered into the
 * main freezer is halved, and the other half goes to the same rack, box and
 * well in the backup. The backup gets the main freezer's racks and boxes —
 * matched by name where it already has them, created where it doesn't.
 * Pass `backupId` for an existing freezer, or `name` to make a new one.
 */
export async function pairBackupFreezer(
  orgId: string,
  actorId: string | null,
  mainId: string,
  input: { backupId?: string | null; name?: string | null }
) {
  return db.transaction(async (tx) => {
    const main = await getLocation(orgId, mainId, tx);
    if (main.kind !== "freezer") throw new ServiceError("Only a freezer can have a backup freezer", 400);
    if (main.mirrorOfId) throw new ServiceError("This freezer is itself a backup", 400);
    if (await getTwin(orgId, mainId, tx)) throw new ServiceError("This freezer already has a backup", 400);

    let backup;
    if (input.backupId) {
      backup = await getLocation(orgId, input.backupId, tx);
      if (backup.id === main.id) throw new ServiceError("A freezer can't back itself up", 400);
      if (backup.kind !== "freezer") throw new ServiceError("The backup must be a freezer", 400);
      if (backup.mirrorOfId) throw new ServiceError("That freezer already backs up another one", 400);
      if (await getTwin(orgId, backup.id, tx)) {
        throw new ServiceError("That freezer has a backup of its own", 400);
      }
    } else {
      const name = input.name?.trim();
      if (!name) throw new ServiceError("Validation failed", 400, { name: "Name is required" });
      [backup] = await tx
        .insert(locations)
        .values({ organizationId: orgId, name, kind: "freezer", parentId: main.parentId })
        .returning();
    }
    await tx.update(locations).set({ mirrorOfId: main.id }).where(eq(locations.id, backup.id));

    const all = await tx.select().from(locations).where(eq(locations.organizationId, orgId));
    const childrenOf = (parentId: string) => all.filter((l) => l.parentId === parentId);
    let created = 0;
    // Walk the main freezer; give each place a twin under its parent's twin.
    const copy = async (fromId: string, toId: string) => {
      const existing = childrenOf(toId);
      for (const child of childrenOf(fromId)) {
        let twin =
          existing.find((e) => e.mirrorOfId === child.id) ??
          existing.find((e) => !e.mirrorOfId && e.kind === child.kind && e.name === child.name);
        if (twin) {
          if (twin.mirrorOfId !== child.id) {
            await tx.update(locations).set({ mirrorOfId: child.id }).where(eq(locations.id, twin.id));
            twin.mirrorOfId = child.id;
          }
        } else {
          [twin] = await tx
            .insert(locations)
            .values({
              organizationId: orgId,
              name: child.name,
              kind: child.kind,
              parentId: toId,
              gridRows: child.gridRows,
              gridCols: child.gridCols,
              mirrorOfId: child.id,
            })
            .returning();
          created++;
        }
        await copy(child.id, twin.id);
      }
    };
    await copy(main.id, backup.id);

    await logAudit(
      {
        orgId,
        actorId,
        action: "location.backup",
        targetKind: "location",
        targetId: main.id,
        targetLabel: main.name,
        diff: { backup: backup.name, created },
      },
      tx
    );
    return { backup, created };
  });
}

/** Stop a freezer being a backup. Its racks, boxes and tubes stay where they are. */
export async function unpairBackupFreezer(orgId: string, actorId: string | null, backupId: string) {
  const backup = await getLocation(orgId, backupId);
  if (!backup.mirrorOfId) throw new ServiceError("This freezer isn't a backup", 400);
  const all = await listLocations(orgId);
  const ids: string[] = [];
  const walk = (id: string) => {
    ids.push(id);
    all.filter((l) => l.parentId === id).forEach((l) => walk(l.id));
  };
  walk(backupId);
  await db
    .update(locations)
    .set({ mirrorOfId: null })
    .where(and(eq(locations.organizationId, orgId), inArray(locations.id, ids)));
  await logAudit({
    orgId,
    actorId,
    action: "location.unbackup",
    targetKind: "location",
    targetId: backupId,
    targetLabel: backup.name,
  });
}

/**
 * Rename a place, or move it (with everything inside it) under another one —
 * say a rack into the backup freezer when the main one fails. A place can't
 * go inside itself or anything it holds.
 */
export async function updateLocation(
  orgId: string,
  actorId: string | null,
  id: string,
  input: { name?: string; parentId?: string | null }
) {
  const before = await getLocation(orgId, id);
  const patch: { name?: string; parentId?: string | null } = {};
  if (input.name !== undefined) {
    if (!input.name.trim()) throw new ServiceError("Validation failed", 400, { name: "Name is required" });
    patch.name = input.name.trim();
  }
  if (input.parentId !== undefined && input.parentId !== before.parentId) {
    if (input.parentId) {
      const all = await listLocations(orgId);
      const byId = new Map(all.map((l) => [l.id, l]));
      if (!byId.has(input.parentId)) throw new ServiceError("Location not found", 404);
      for (let at = byId.get(input.parentId); at; at = at.parentId ? byId.get(at.parentId) : undefined) {
        if (at.id === id) {
          throw new ServiceError("Validation failed", 400, { parentId: "A place can't go inside itself" });
        }
      }
    }
    patch.parentId = input.parentId;
  }
  if (Object.keys(patch).length === 0) return before;

  const [row] = await db
    .update(locations)
    .set(patch)
    .where(and(eq(locations.organizationId, orgId), eq(locations.id, id)))
    .returning();
  // Keep the backup copy in step: same name, and moved alongside when its new
  // home has a twin of its own.
  const twin = await getTwin(orgId, id);
  if (twin) {
    const twinPatch: { name?: string; parentId?: string | null } = {};
    if (patch.name && twin.name === before.name) twinPatch.name = patch.name;
    if (patch.parentId) {
      const parentTwin = await getTwin(orgId, patch.parentId);
      if (parentTwin) twinPatch.parentId = parentTwin.id;
    }
    if (Object.keys(twinPatch).length > 0) {
      await db.update(locations).set(twinPatch).where(eq(locations.id, twin.id));
    }
  }
  const label = async (locId: string | null) => (locId ? (await getLocation(orgId, locId)).name : "—");
  await logAudit({
    orgId,
    actorId,
    action: "location.update",
    targetKind: "location",
    targetId: id,
    targetLabel: row.name,
    diff: {
      before: { name: before.name, ...(patch.parentId !== undefined ? { parent: await label(before.parentId) } : {}) },
      after: { name: row.name, ...(patch.parentId !== undefined ? { parent: await label(row.parentId) } : {}) },
    },
  });
  return row;
}

/**
 * Boxes always have a grid (9×9 unless told otherwise). Racks have one only if
 * asked for — a tube rack has positions, a freezer rack that holds boxes
 * doesn't. Nothing else is gridded.
 */
function gridFor(kind: LocationKind, rows?: number | null, cols?: number | null) {
  const gridded = kind === "box" || (kind === "rack" && Boolean(rows) && Boolean(cols));
  if (!gridded) return { rows: null, cols: null };
  const r = rows ?? 9;
  const c = cols ?? 9;
  const errors: Record<string, string> = {};
  if (!Number.isInteger(r) || r < 1 || r > MAX_GRID_ROWS) errors.gridRows = `Rows must be 1–${MAX_GRID_ROWS}`;
  if (!Number.isInteger(c) || c < 1 || c > MAX_GRID_COLS) errors.gridCols = `Columns must be 1–${MAX_GRID_COLS}`;
  if (Object.keys(errors).length > 0) throw new ServiceError("Validation failed", 400, errors);
  return { rows: r, cols: c };
}

/** Which wells of a gridded location are taken, and by what. */
export async function getOccupiedPositions(orgId: string, locationId: string, tx: Tx = db) {
  return tx
    .select({
      entityId: entities.id,
      displayId: entities.displayId,
      name: entities.name,
      row: entities.positionRow,
      col: entities.positionCol,
    })
    .from(entities)
    .where(
      and(
        eq(entities.organizationId, orgId),
        eq(entities.locationId, locationId),
        isNull(entities.deletedAt),
        isNotNull(entities.positionRow),
        isNotNull(entities.positionCol)
      )
    ) as Promise<{ entityId: string; displayId: string; name: string; row: number; col: number }[]>;
}

/**
 * Throws a form-friendly error unless (row, col) is a free well in this
 * location. Both null means "somewhere in the location", which is always fine.
 */
export async function assertPositionAvailable(
  orgId: string,
  input: {
    locationId: string | null;
    row: number | null;
    col: number | null;
    /** The record being moved, which may keep its own well. */
    entityId?: string;
  },
  tx: Tx = db
) {
  const { locationId, row, col } = input;
  if (row == null && col == null) return;
  const fail = (message: string): never => {
    throw new ServiceError("Validation failed", 400, { position: message });
  };
  if (row == null || col == null) fail("Give both a row and a column");
  if (!locationId) fail("Pick a location before a position");

  const location = await getLocation(orgId, locationId!, tx);
  const occupant = await tx
    .select({ displayId: entities.displayId })
    .from(entities)
    .where(
      and(
        eq(entities.organizationId, orgId),
        eq(entities.locationId, locationId!),
        eq(entities.positionRow, row!),
        eq(entities.positionCol, col!),
        isNull(entities.deletedAt),
        ...(input.entityId ? [ne(entities.id, input.entityId)] : [])
      )
    )
    .limit(1);
  const problem = positionProblem(
    { rows: location.gridRows, cols: location.gridCols },
    row!,
    col!,
    occupant[0]?.displayId
  );
  if (problem) fail(problem);
}

export async function deleteLocation(orgId: string, actorId: string | null, id: string) {
  const loc = await getLocation(orgId, id);
  const children = await db
    .select({ id: locations.id })
    .from(locations)
    .where(and(eq(locations.organizationId, orgId), eq(locations.parentId, id)))
    .limit(1);
  if (children.length > 0) throw new ServiceError("Cannot delete a location that has sub-locations", 400);
  await db.delete(locations).where(and(eq(locations.organizationId, orgId), eq(locations.id, id)));
  // Its backup copy stays (it may hold tubes) but no longer copies anything.
  await db
    .update(locations)
    .set({ mirrorOfId: null })
    .where(and(eq(locations.organizationId, orgId), eq(locations.mirrorOfId, id)));
  await logAudit({
    orgId,
    actorId,
    action: "location.delete",
    targetKind: "location",
    targetId: id,
    targetLabel: loc.name,
  });
}

/** Entities stored directly in a location (used for the box grid view). */
export async function getLocationContents(orgId: string, locationId: string) {
  return db
    .select({
      id: entities.id,
      displayId: entities.displayId,
      name: entities.name,
      positionRow: entities.positionRow,
      positionCol: entities.positionCol,
      typeSlug: entityTypes.slug,
      typeName: entityTypes.name,
      typeColor: entityTypes.color,
    })
    .from(entities)
    .innerJoin(entityTypes, eq(entities.entityTypeId, entityTypes.id))
    .where(
      and(
        eq(entities.organizationId, orgId),
        eq(entities.locationId, locationId),
        isNull(entities.deletedAt)
      )
    );
}
