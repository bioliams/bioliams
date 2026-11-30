"use server";

import { revalidatePath } from "next/cache";
import { requireOrg } from "@/lib/tenant";
import { requireCan } from "@/lib/permissions";
import {
  createLocation,
  deleteLocation,
  updateLocation,
  pairBackupFreezer,
  unpairBackupFreezer,
  getOccupiedPositions,
  type LocationKind,
} from "@/lib/services/locations";
import { updateEntity } from "@/lib/services/entities";
import { type ActionResult, actionError } from "@/lib/action-result";

export async function createLocationAction(input: {
  name: string;
  kind: LocationKind;
  parentId?: string | null;
  gridRows?: number | null;
  gridCols?: number | null;
}): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "storage:write");
    await createLocation(ctx.orgId, ctx.userId, input);
    revalidatePath("/locations");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

export async function updateLocationAction(
  id: string,
  input: { name?: string; parentId?: string | null }
): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "storage:write");
    await updateLocation(ctx.orgId, ctx.userId, id, input);
    revalidatePath("/locations");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

export async function pairBackupAction(
  mainId: string,
  input: { backupId?: string | null; name?: string | null }
): Promise<ActionResult<{ created: number }>> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "storage:write");
    const { created } = await pairBackupFreezer(ctx.orgId, ctx.userId, mainId, input);
    revalidatePath("/locations");
    return { ok: true, value: { created } };
  } catch (err) {
    return actionError(err);
  }
}

export async function unpairBackupAction(backupId: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "storage:write");
    await unpairBackupFreezer(ctx.orgId, ctx.userId, backupId);
    revalidatePath("/locations");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

export async function deleteLocationAction(id: string): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "storage:write");
    await deleteLocation(ctx.orgId, ctx.userId, id);
    revalidatePath("/locations");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

/** Place or clear an entity's position within a box. */
export async function assignPositionAction(
  entityId: string,
  locationId: string | null,
  positionRow: number | null,
  positionCol: number | null
): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "storage:write");
    await updateEntity(ctx.orgId, ctx.userId, entityId, { locationId, positionRow, positionCol });
    revalidatePath("/locations");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

/** Which wells of a box or rack are taken — for the position picker. */
export async function getOccupancyAction(
  locationId: string
): Promise<ActionResult<{ entityId: string; displayId: string; name: string; row: number; col: number }[]>> {
  const ctx = await requireOrg();
  try {
    return { ok: true, value: await getOccupiedPositions(ctx.orgId, locationId) };
  } catch (err) {
    return actionError(err);
  }
}
