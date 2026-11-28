import { getT } from "@/i18n/server";
import { requireOrg } from "@/lib/tenant";
import { can } from "@/lib/permissions";
import { roleHolderCounts, roleOptions } from "@/lib/services/roles";
import { RolesManager } from "./roles-manager";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("settings.roles.title")} · BioLIMS` };
}

export default async function RolesPage() {
  const ctx = await requireOrg();
  const t = await getT();
  const [roles, counts] = await Promise.all([roleOptions(ctx.orgId, t as never), roleHolderCounts(ctx.orgId)]);
  return (
    <RolesManager
      canManage={can(ctx, "members:manage")}
      roles={roles.map((r) => ({ ...r, holders: counts[r.value] ?? 0 }))}
    />
  );
}
