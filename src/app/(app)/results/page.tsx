import { getT } from "@/i18n/server";
import { requireOrg } from "@/lib/tenant";
import { can } from "@/lib/permissions";
import { listEntityTypes } from "@/lib/services/entities";
import { listAnalytes, resultsSheet } from "@/lib/services/results";
import { ResultsSheet } from "./results-sheet";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("nav.results")} · BioLIMS` };
}

/** Shown at once; the Excel download carries the whole set. */
const ROW_LIMIT = 300;

export default async function ResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; q?: string; all?: string }>;
}) {
  const { type, q, all } = await searchParams;
  const ctx = await requireOrg();
  const [types, analytes] = await Promise.all([listEntityTypes(ctx.orgId), listAnalytes(ctx.orgId)]);
  // Results are usually about samples, so start there when there are any.
  const typeSlug =
    types.find((t) => t.slug === type)?.slug ?? types.find((t) => t.slug === "sample")?.slug ?? types[0]?.slug;
  const showAll = all === "1";
  const rows = typeSlug
    ? await resultsSheet(ctx.orgId, typeSlug, ctx.projectIds, { search: q, onlyWithResults: !showAll && !q })
    : [];

  return (
    <ResultsSheet
      types={types.map((t) => ({ slug: t.slug, name: t.name }))}
      typeSlug={typeSlug ?? ""}
      query={q ?? ""}
      showAll={showAll}
      analytes={analytes.map((a) => ({
        id: a.id,
        name: a.name,
        code: a.code,
        unit: a.unit,
        category: a.category,
        refLow: a.refLow,
        refHigh: a.refHigh,
      }))}
      rows={rows.slice(0, ROW_LIMIT).map((r) => ({
        id: r.id,
        displayId: r.displayId,
        name: r.name,
        values: Object.fromEntries(Object.entries(r.results).map(([k, v]) => [k, v.value])),
      }))}
      total={rows.length}
      canWrite={can(ctx.role, "records:write")}
      canDefine={can(ctx.role, "schema:write")}
    />
  );
}
