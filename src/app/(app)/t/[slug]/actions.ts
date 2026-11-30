"use server";

import { revalidatePath } from "next/cache";
import { requireOrg } from "@/lib/tenant";
import { requireCan, can } from "@/lib/permissions";
import {
  createEntity,
  createEntityWithAliquots,
  backupHalf,
  updateEntity,
  deleteEntity,
  ServiceError,
  type AliquotInput,
  type CreateEntityInput,
  type UpdateEntityInput,
} from "@/lib/services/entities";
import { type ActionResult, actionError } from "@/lib/action-result";
import { getT } from "@/i18n/server";
import { translateServerMessage } from "@/i18n/server-errors";

/** `value` carries the record's display ID on success. */
export async function createEntityAction(
  input: CreateEntityInput,
  /** Aliquots registered with it, each in its own place. */
  aliquots: AliquotInput[] = [],
  /** Halve it into the backup freezer, same rack, box and well. */
  options: { backup?: boolean } = {}
): Promise<ActionResult<string>> {
  const ctx = await requireOrg();
  const t = await getT();
  try {
    requireCan(ctx, "records:write");
    let main = input;
    let all = aliquots;
    if (options.backup) {
      const half = await backupHalf(ctx.orgId, input, `${input.name.trim()} — ${t("record.backup.suffix")}`);
      main = half.main;
      all = [half.backup, ...aliquots];
    }
    const row = all.length
      ? (
          await createEntityWithAliquots(ctx.orgId, ctx.userId, main, all, (n) =>
            t("record.aliquots.number", { n })
          )
        ).parent
      : await createEntity(ctx.orgId, ctx.userId, main);
    revalidatePath(`/t/${input.typeSlug}`);
    revalidatePath("/");
    if (all.length) revalidatePath("/locations");
    return { ok: true, value: row.displayId };
  } catch (err) {
    return actionError(err);
  }
}

export async function updateEntityAction(
  entityId: string,
  typeSlug: string,
  input: UpdateEntityInput
): Promise<ActionResult<string>> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "records:write");
    const row = await updateEntity(ctx.orgId, ctx.userId, entityId, input);
    revalidatePath(`/t/${typeSlug}`);
    revalidatePath(`/t/${typeSlug}/${row.displayId}`);
    revalidatePath("/locations");
    return { ok: true, value: row.displayId };
  } catch (err) {
    return actionError(err);
  }
}

export async function deleteEntityAction(
  entityId: string,
  typeSlug: string
): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "records:write");
    await deleteEntity(ctx.orgId, ctx.userId, entityId);
    revalidatePath(`/t/${typeSlug}`);
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

/** Bulk create from a parsed CSV. Reports per-row errors without aborting the import. */
export async function importEntitiesAction(
  typeSlug: string,
  rows: { name: string; data: Record<string, unknown> }[]
): Promise<{ created: number; failures: { row: number; message: string }[] }> {
  const ctx = await requireOrg();
  const t = await getT();
  if (!can(ctx, "records:write")) {
    return { created: 0, failures: [{ row: 0, message: t("errors.forbidden") }] };
  }
  const failures: { row: number; message: string }[] = [];
  let created = 0;

  for (const [i, row] of rows.entries()) {
    try {
      await createEntity(ctx.orgId, ctx.userId, { typeSlug, name: row.name, data: row.data });
      created++;
    } catch (err) {
      const detail =
        err instanceof ServiceError && err.fieldErrors
          ? Object.entries(err.fieldErrors)
              .map(([k, v]) => `${k}: ${translateServerMessage(v, t)}`)
              .join("; ")
          : err instanceof Error
            ? translateServerMessage(err.message, t)
            : t("errors.generic");
      failures.push({ row: i + 2, message: detail }); // +2 = header row + 1-indexed
    }
  }
  revalidatePath(`/t/${typeSlug}`);
  return { created, failures };
}
