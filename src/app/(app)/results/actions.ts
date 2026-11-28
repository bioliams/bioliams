"use server";

import { revalidatePath } from "next/cache";
import { requireOrg } from "@/lib/tenant";
import { getT } from "@/i18n/server";
import { requireCan } from "@/lib/permissions";
import {
  addDefaultAnalytes,
  createAnalyte,
  importResults,
  resultsSheet,
  saveResults,
  setAnalyteArchived,
  updateAnalyte,
  listAnalytes,
  type AnalyteInput,
  type ResultEntry,
} from "@/lib/services/results";
import { type ActionResult, actionError } from "@/lib/action-result";

function revalidate() {
  revalidatePath("/results");
  revalidatePath("/results/analytes");
}

export async function saveAnalyteAction(id: string | null, input: AnalyteInput): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    // Defining what a lab measures is schema, like defining record types.
    requireCan(ctx, "schema:write");
    if (id) await updateAnalyte(ctx.orgId, ctx.userId, id, input);
    else await createAnalyte(ctx.orgId, ctx.userId, input);
    revalidate();
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

export async function archiveAnalyteAction(id: string, archived: boolean): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "schema:write");
    await setAnalyteArchived(ctx.orgId, ctx.userId, id, archived);
    revalidate();
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

export async function addDefaultAnalytesAction(): Promise<ActionResult<number>> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "schema:write");
    const added = await addDefaultAnalytes(ctx.orgId, ctx.userId, (await getT()).locale);
    revalidate();
    return { ok: true, value: added };
  } catch (err) {
    return actionError(err);
  }
}

export async function saveResultsAction(
  entityId: string,
  entries: ResultEntry[],
  path?: string
): Promise<ActionResult<number>> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "records:write");
    const { changed } = await saveResults(ctx.orgId, ctx.userId, entityId, entries, ctx.projectIds);
    revalidatePath("/results");
    if (path) revalidatePath(path);
    return { ok: true, value: changed };
  } catch (err) {
    return actionError(err);
  }
}

/** The worksheet as rows, for an Excel download. */
export async function exportResultsAction(typeSlug: string, onlyWithResults: boolean) {
  const ctx = await requireOrg();
  const [list, rows] = await Promise.all([
    listAnalytes(ctx.orgId),
    resultsSheet(ctx.orgId, typeSlug, ctx.projectIds, { onlyWithResults }),
  ]);
  const headers = ["ID", "Name", ...list.map((a) => (a.unit ? `${a.name} (${a.unit})` : a.name))];
  return {
    headers,
    rows: rows.map((r) => [r.displayId, r.name, ...list.map((a) => r.results[a.id]?.value ?? "")]),
  };
}

export async function importResultsAction(
  rows: Record<string, string>[]
): Promise<ActionResult<{ saved: number; failures: { row: number; message: string }[] }>> {
  const ctx = await requireOrg();
  try {
    requireCan(ctx, "records:write");
    if (rows.length > 5000) throw new Error("At most 5000 rows per import");
    const value = await importResults(ctx.orgId, ctx.userId, ctx.projectIds, rows);
    revalidatePath("/results");
    return { ok: true, value };
  } catch (err) {
    return actionError(err);
  }
}
