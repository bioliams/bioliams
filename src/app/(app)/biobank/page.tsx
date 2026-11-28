import { getT } from "@/i18n/server";
import { requireOrg } from "@/lib/tenant";
import { can } from "@/lib/permissions";
import { listBiobankRequests } from "@/lib/services/biobank";
import { listInventory } from "@/lib/services/inventory";
import { BiobankView } from "./biobank-view";

export async function generateMetadata() {
  const t = await getT();
  return { title: `${t("nav.biobank")} · BioLIMS` };
}

export default async function BiobankPage() {
  const ctx = await requireOrg();
  const canManage = can(ctx.role, "biobank:manage");
  const canApprove = can(ctx.role, "biobank:approve");
  const canRequest = can(ctx.role, "records:write");
  const [rows, stock] = await Promise.all([
    listBiobankRequests(ctx.orgId),
    // Requesters pick from stock when asking; the biobank takes from it.
    canRequest || canManage ? listInventory(ctx.orgId) : Promise.resolve([]),
  ]);
  // Stay inside the person's projects, as every other list does.
  const inScope = (projectId: string | null) =>
    ctx.projectIds.length === 0 || projectId === null || ctx.projectIds.includes(projectId);

  return (
    <BiobankView
      requests={rows.map(({ request, enteredByName, handlerName, approverName, items }) => ({
        id: request.id,
        title: request.title,
        details: request.details,
        neededBy: request.neededBy?.toISOString().slice(0, 10) ?? null,
        status: request.status,
        response: request.response,
        requestedBy: request.requestedBy,
        requesterName: request.requesterName,
        enteredByName,
        handlerName,
        approverName,
        approvedAt: request.approvedAt?.toISOString() ?? null,
        approvalNote: request.approvalNote,
        // Freezer positions are the biobank's business, not the requester's —
        // strip them here so they never reach the browser.
        items: canManage ? items : items.map((i) => ({ ...i, where: null })),
        createdAt: request.createdAt.toISOString(),
        updatedAt: request.updatedAt.toISOString(),
      }))}
      userId={ctx.userId}
      userName={ctx.userName}
      canRequest={canRequest}
      canManage={canManage}
      canApprove={canApprove}
      stockOptions={stock
        .filter(({ entity }) => canManage || inScope(entity.projectId))
        .map(({ entity, item, typeName, locationName }) => ({
          entityId: entity.id,
          displayId: entity.displayId,
          name: entity.name,
          typeName,
          quantity: item.quantity,
          unit: item.unit,
          where: canManage ? locationName : null,
        }))}
    />
  );
}
