import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { analytes, entities, entityTypes, testResults } from "@/db/schema";
import { logAudit } from "@/lib/audit";
import { ServiceError } from "@/lib/service-error";
import { projectScope } from "./projects";

/**
 * The analytes a lab starts with: a routine chemistry and blood count panel,
 * in the units most labs report. Ranges are typical adult reference values —
 * a starting point each lab should check against its own kits.
 */
export const DEFAULT_ANALYTES: {
  category: string;
  name: string;
  code: string;
  unit: string;
  refLow?: string;
  refHigh?: string;
}[] = [
  { category: "Biochemistry", name: "Glucose (fasting)", code: "FBS", unit: "mg/dL", refLow: "70", refHigh: "100" },
  { category: "Biochemistry", name: "Urea", code: "UREA", unit: "mg/dL", refLow: "15", refHigh: "45" },
  { category: "Biochemistry", name: "Creatinine", code: "CREA", unit: "mg/dL", refLow: "0.6", refHigh: "1.3" },
  { category: "Biochemistry", name: "Uric acid", code: "UA", unit: "mg/dL", refLow: "3.5", refHigh: "7.2" },
  { category: "Biochemistry", name: "Total cholesterol", code: "CHOL", unit: "mg/dL", refHigh: "200" },
  { category: "Biochemistry", name: "Triglycerides", code: "TG", unit: "mg/dL", refHigh: "150" },
  { category: "Biochemistry", name: "HDL cholesterol", code: "HDL", unit: "mg/dL", refLow: "40" },
  { category: "Biochemistry", name: "LDL cholesterol", code: "LDL", unit: "mg/dL", refHigh: "130" },
  { category: "Biochemistry", name: "AST (SGOT)", code: "AST", unit: "U/L", refHigh: "40" },
  { category: "Biochemistry", name: "ALT (SGPT)", code: "ALT", unit: "U/L", refHigh: "41" },
  { category: "Biochemistry", name: "Alkaline phosphatase", code: "ALP", unit: "U/L", refLow: "44", refHigh: "147" },
  { category: "Biochemistry", name: "Total bilirubin", code: "TBIL", unit: "mg/dL", refLow: "0.1", refHigh: "1.2" },
  { category: "Biochemistry", name: "Albumin", code: "ALB", unit: "g/dL", refLow: "3.5", refHigh: "5.0" },
  { category: "Biochemistry", name: "Total protein", code: "TP", unit: "g/dL", refLow: "6.0", refHigh: "8.3" },
  { category: "Biochemistry", name: "Sodium", code: "NA", unit: "mmol/L", refLow: "135", refHigh: "145" },
  { category: "Biochemistry", name: "Potassium", code: "K", unit: "mmol/L", refLow: "3.5", refHigh: "5.1" },
  { category: "Biochemistry", name: "Calcium", code: "CA", unit: "mg/dL", refLow: "8.6", refHigh: "10.3" },
  { category: "Hematology", name: "WBC", code: "WBC", unit: "10³/µL", refLow: "4.0", refHigh: "11.0" },
  { category: "Hematology", name: "RBC", code: "RBC", unit: "10⁶/µL", refLow: "4.2", refHigh: "5.9" },
  { category: "Hematology", name: "Hemoglobin", code: "HGB", unit: "g/dL", refLow: "12.0", refHigh: "17.5" },
  { category: "Hematology", name: "Hematocrit", code: "HCT", unit: "%", refLow: "36", refHigh: "52" },
  { category: "Hematology", name: "Platelets", code: "PLT", unit: "10³/µL", refLow: "150", refHigh: "450" },
  { category: "Diabetes", name: "HbA1c", code: "HBA1C", unit: "%", refLow: "4.0", refHigh: "5.6" },
  { category: "Hormones", name: "TSH", code: "TSH", unit: "µIU/mL", refLow: "0.4", refHigh: "4.0" },
  { category: "Inflammation", name: "CRP", code: "CRP", unit: "mg/L", refHigh: "5" },
  { category: "Inflammation", name: "ESR", code: "ESR", unit: "mm/h", refHigh: "20" },
  { category: "Vitamins & iron", name: "Vitamin D (25-OH)", code: "VITD", unit: "ng/mL", refLow: "30", refHigh: "100" },
  { category: "Vitamins & iron", name: "Ferritin", code: "FERR", unit: "ng/mL", refLow: "20", refHigh: "250" },
];

export type Analyte = typeof analytes.$inferSelect;

export async function listAnalytes(orgId: string, opts: { includeArchived?: boolean } = {}) {
  return db
    .select()
    .from(analytes)
    .where(
      and(eq(analytes.organizationId, orgId), opts.includeArchived ? undefined : isNull(analytes.archivedAt))
    )
    .orderBy(asc(analytes.sortOrder), asc(analytes.name));
}

/** Add whichever default analytes the lab doesn't have yet (matched by name). */
export async function addDefaultAnalytes(orgId: string, actorId: string | null) {
  const rows = await db
    .insert(analytes)
    .values(
      DEFAULT_ANALYTES.map((a, i) => ({
        organizationId: orgId,
        name: a.name,
        code: a.code,
        unit: a.unit,
        category: a.category,
        refLow: a.refLow ?? null,
        refHigh: a.refHigh ?? null,
        sortOrder: (i + 1) * 10,
      }))
    )
    .onConflictDoNothing()
    .returning({ id: analytes.id });
  if (rows.length) {
    await logAudit({
      orgId,
      actorId,
      action: "analyte.defaults",
      targetKind: "analyte",
      targetId: orgId,
      diff: { added: rows.length },
    });
  }
  return rows.length;
}

export interface AnalyteInput {
  name: string;
  code?: string | null;
  unit?: string | null;
  category?: string | null;
  refLow?: string | null;
  refHigh?: string | null;
  sortOrder?: number | null;
}

function parseAnalyte(input: AnalyteInput) {
  const name = input.name?.trim();
  if (!name) throw new ServiceError("Validation failed", 400, { name: "Name the analyte" });
  const num = (key: "refLow" | "refHigh") => {
    const raw = input[key]?.toString().trim();
    if (!raw) return null;
    if (!Number.isFinite(Number(raw))) {
      throw new ServiceError("Validation failed", 400, { [key]: "Enter a number" });
    }
    return raw;
  };
  const refLow = num("refLow");
  const refHigh = num("refHigh");
  if (refLow !== null && refHigh !== null && Number(refLow) > Number(refHigh)) {
    throw new ServiceError("Validation failed", 400, { refHigh: "The upper limit is below the lower one" });
  }
  return {
    name,
    code: input.code?.trim() || null,
    unit: input.unit?.trim() || null,
    category: input.category?.trim() || null,
    refLow,
    refHigh,
    ...(input.sortOrder != null ? { sortOrder: Math.round(input.sortOrder) } : {}),
  };
}

function isUniqueViolation(err: unknown) {
  return typeof err === "object" && err !== null && "code" in err && (err as { code: string }).code === "23505";
}

export async function createAnalyte(orgId: string, actorId: string | null, input: AnalyteInput) {
  const values = parseAnalyte(input);
  try {
    const [row] = await db
      .insert(analytes)
      .values({ organizationId: orgId, sortOrder: 1000, ...values })
      .returning();
    await logAudit({
      orgId,
      actorId,
      action: "analyte.create",
      targetKind: "analyte",
      targetId: row.id,
      targetLabel: row.name,
      diff: { after: values },
    });
    return row;
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new ServiceError("Validation failed", 400, { name: "There's already an analyte with that name" });
    }
    throw err;
  }
}

export async function updateAnalyte(orgId: string, actorId: string | null, id: string, input: AnalyteInput) {
  const values = parseAnalyte(input);
  const [before] = await db
    .select()
    .from(analytes)
    .where(and(eq(analytes.organizationId, orgId), eq(analytes.id, id)))
    .limit(1);
  if (!before) throw new ServiceError("Analyte not found", 404);
  try {
    const [row] = await db
      .update(analytes)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(analytes.id, id))
      .returning();
    await logAudit({
      orgId,
      actorId,
      action: "analyte.update",
      targetKind: "analyte",
      targetId: id,
      targetLabel: row.name,
      diff: {
        before: { name: before.name, code: before.code, unit: before.unit, category: before.category, refLow: before.refLow, refHigh: before.refHigh },
        after: { name: row.name, code: row.code, unit: row.unit, category: row.category, refLow: row.refLow, refHigh: row.refHigh },
      },
    });
    return row;
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new ServiceError("Validation failed", 400, { name: "There's already an analyte with that name" });
    }
    throw err;
  }
}

/** Hide an analyte from entry forms; results already recorded keep it. */
export async function setAnalyteArchived(orgId: string, actorId: string | null, id: string, archived: boolean) {
  const [row] = await db
    .update(analytes)
    .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
    .where(and(eq(analytes.organizationId, orgId), eq(analytes.id, id)))
    .returning();
  if (!row) throw new ServiceError("Analyte not found", 404);
  await logAudit({
    orgId,
    actorId,
    action: archived ? "analyte.archive" : "analyte.restore",
    targetKind: "analyte",
    targetId: id,
    targetLabel: row.name,
  });
}

/** A record's results, with the analyte each belongs to. */
export async function listResultsForEntity(orgId: string, entityId: string) {
  return db
    .select({ result: testResults, analyte: analytes })
    .from(testResults)
    .innerJoin(analytes, eq(testResults.analyteId, analytes.id))
    .where(and(eq(testResults.organizationId, orgId), eq(testResults.entityId, entityId)))
    .orderBy(asc(analytes.sortOrder), asc(analytes.name));
}

export interface ResultEntry {
  analyteId: string;
  /** Blank removes the result. */
  value: string;
  /** YYYY-MM-DD */
  measuredAt?: string | null;
  note?: string | null;
}

/**
 * Save a set of results for one record: new values are added, changed ones
 * replaced, blanked ones removed. One audit entry lists what changed.
 */
export async function saveResults(
  orgId: string,
  actorId: string | null,
  entityId: string,
  entries: ResultEntry[],
  projectIds: string[] = []
) {
  if (entries.length > 500) throw new ServiceError("Too many results at once", 400);
  const scope = projectScope(projectIds);
  const [entity] = await db
    .select({ id: entities.id, displayId: entities.displayId, name: entities.name })
    .from(entities)
    .where(
      and(
        eq(entities.organizationId, orgId),
        eq(entities.id, entityId),
        isNull(entities.deletedAt),
        ...(scope ? [scope] : [])
      )
    )
    .limit(1);
  if (!entity) throw new ServiceError("Record not found", 404);

  const ids = [...new Set(entries.map((e) => e.analyteId))];
  const known = ids.length
    ? await db
        .select()
        .from(analytes)
        .where(and(eq(analytes.organizationId, orgId), inArray(analytes.id, ids)))
    : [];
  const byId = new Map(known.map((a) => [a.id, a]));
  if (known.length !== ids.length) throw new ServiceError("Unknown analyte", 400);

  return db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(testResults)
      .where(and(eq(testResults.entityId, entityId), inArray(testResults.analyteId, ids.length ? ids : [""])))
      .for("update");
    const current = new Map(existing.map((r) => [r.analyteId, r]));
    const changes: string[] = [];
    const now = new Date();

    for (const entry of entries) {
      const analyte = byId.get(entry.analyteId)!;
      const value = entry.value?.trim() ?? "";
      const was = current.get(entry.analyteId);
      let measuredAt: Date | null = null;
      if (entry.measuredAt) {
        measuredAt = new Date(`${entry.measuredAt}T00:00:00Z`);
        if (Number.isNaN(measuredAt.getTime())) {
          throw new ServiceError("Validation failed", 400, { measuredAt: "Not a valid date" });
        }
      }
      const note = entry.note?.trim() || null;

      if (!value) {
        if (was) {
          await tx.delete(testResults).where(eq(testResults.id, was.id));
          changes.push(`${analyte.name}: ${was.value} → —`);
        }
        continue;
      }
      if (was) {
        const same =
          was.value === value &&
          (was.measuredAt?.getTime() ?? null) === (measuredAt?.getTime() ?? null) &&
          (was.note ?? null) === note;
        if (same) continue;
        await tx
          .update(testResults)
          .set({ value, measuredAt, note, enteredBy: actorId, updatedAt: now })
          .where(eq(testResults.id, was.id));
        if (was.value !== value) changes.push(`${analyte.name}: ${was.value} → ${value}`);
      } else {
        await tx.insert(testResults).values({
          organizationId: orgId,
          entityId,
          analyteId: analyte.id,
          value,
          // Copied, so a later change to the analyte's unit can't re-label it.
          unit: analyte.unit,
          measuredAt,
          note,
          enteredBy: actorId,
        });
        changes.push(`${analyte.name}: ${value}${analyte.unit ? ` ${analyte.unit}` : ""}`);
      }
    }

    if (changes.length) {
      await logAudit(
        {
          orgId,
          actorId,
          action: "results.save",
          targetKind: "entity",
          targetId: entityId,
          targetLabel: `${entity.displayId} ${entity.name}`,
          diff: { results: changes.join(" · ") },
        },
        tx
      );
    }
    return { changed: changes.length };
  });
}

/**
 * Records of one type with their results, for the worksheet: one row per
 * record, one column per analyte.
 */
export async function resultsSheet(
  orgId: string,
  typeSlug: string,
  projectIds: string[],
  opts: { search?: string; onlyWithResults?: boolean; limit?: number } = {}
) {
  const scope = projectScope(projectIds);
  const records = await db
    .select({ id: entities.id, displayId: entities.displayId, name: entities.name })
    .from(entities)
    .innerJoin(entityTypes, eq(entities.entityTypeId, entityTypes.id))
    .where(
      and(
        eq(entities.organizationId, orgId),
        eq(entityTypes.slug, typeSlug),
        isNull(entities.deletedAt),
        ...(scope ? [scope] : [])
      )
    )
    .orderBy(asc(entities.displayId))
    .limit(opts.limit ?? 5000);

  const q = opts.search?.trim().toLowerCase();
  const matched = q
    ? records.filter((r) => `${r.displayId} ${r.name}`.toLowerCase().includes(q))
    : records;

  const values: (typeof testResults.$inferSelect)[] = [];
  const ids = matched.map((r) => r.id);
  // Chunk so a long registry can't blow the parameter limit.
  for (let i = 0; i < ids.length; i += 1000) {
    values.push(
      ...(await db
        .select()
        .from(testResults)
        .where(and(eq(testResults.organizationId, orgId), inArray(testResults.entityId, ids.slice(i, i + 1000)))))
    );
  }
  const byEntity = new Map<string, Record<string, { value: string; unit: string | null }>>();
  for (const v of values) {
    const row = byEntity.get(v.entityId) ?? {};
    row[v.analyteId] = { value: v.value, unit: v.unit };
    byEntity.set(v.entityId, row);
  }
  const rows = matched.map((r) => ({ ...r, results: byEntity.get(r.id) ?? {} }));
  return opts.onlyWithResults ? rows.filter((r) => Object.keys(r.results).length > 0) : rows;
}

/**
 * Import a filled-in worksheet: rows keyed by record ID, columns by analyte
 * (matched by "Name (unit)", name or code). Blank cells are left alone, so
 * importing a partly filled sheet never wipes what's there.
 */
export async function importResults(
  orgId: string,
  actorId: string | null,
  projectIds: string[],
  rows: Record<string, string>[]
) {
  const list = await listAnalytes(orgId);
  const match = (header: string) => {
    const h = header.trim().toLowerCase();
    return list.find(
      (a) =>
        h === a.name.toLowerCase() ||
        h === (a.code ?? "").toLowerCase() ||
        h === `${a.name} (${a.unit ?? ""})`.toLowerCase()
    );
  };
  const failures: { row: number; message: string }[] = [];
  let saved = 0;
  const idKey = (r: Record<string, string>) =>
    Object.keys(r).find((k) => ["id", "record id", "display id", "شناسه"].includes(k.trim().toLowerCase()));

  const wanted = [...new Set(rows.map((r) => r[idKey(r) ?? ""]?.trim()).filter(Boolean))];
  const scope = projectScope(projectIds);
  const found = wanted.length
    ? await db
        .select({ id: entities.id, displayId: entities.displayId })
        .from(entities)
        .where(
          and(
            eq(entities.organizationId, orgId),
            inArray(entities.displayId, wanted),
            isNull(entities.deletedAt),
            ...(scope ? [scope] : [])
          )
        )
    : [];
  const byDisplay = new Map(found.map((f) => [f.displayId, f.id]));

  for (const [i, row] of rows.entries()) {
    const key = idKey(row);
    const displayId = key ? row[key]?.trim() : "";
    if (!displayId) {
      failures.push({ row: i + 2, message: "No record ID" });
      continue;
    }
    const entityId = byDisplay.get(displayId);
    if (!entityId) {
      failures.push({ row: i + 2, message: `Not found: ${displayId}` });
      continue;
    }
    const entries: ResultEntry[] = [];
    for (const [header, raw] of Object.entries(row)) {
      const analyte = match(header);
      if (!analyte || !raw?.trim()) continue;
      entries.push({ analyteId: analyte.id, value: raw.trim() });
    }
    if (entries.length === 0) continue;
    try {
      const { changed } = await saveResults(orgId, actorId, entityId, entries, projectIds);
      saved += changed;
    } catch (err) {
      failures.push({ row: i + 2, message: err instanceof Error ? err.message : "Failed" });
    }
  }
  return { saved, failures };
}

