import { getT } from "@/i18n/server";
import { requireOrg } from "@/lib/tenant";
import { can } from "@/lib/permissions";
import { listAnalytes } from "@/lib/services/results";
import { AnalytesManager } from "./analytes-manager";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("results.analytes")} · BioLIMS` };
}

export default async function AnalytesPage() {
  const ctx = await requireOrg();
  const list = await listAnalytes(ctx.orgId, { includeArchived: true });
  return (
    <AnalytesManager
      canDefine={can(ctx.role, "schema:write")}
      analytes={list.map((a) => ({
        id: a.id,
        name: a.name,
        code: a.code,
        unit: a.unit,
        category: a.category,
        refLow: a.refLow,
        refHigh: a.refHigh,
        sortOrder: a.sortOrder,
        archived: a.archivedAt !== null,
      }))}
    />
  );
}
