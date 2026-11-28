import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { biobankRequests } from "@/db/schema";
import { evaluateStock } from "@/lib/stock-alerts";
import { listInventory } from "./inventory";
import { getLocationTree, type LocationNode } from "./locations";

/**
 * The lab at a glance, for the dashboard: what's waiting on this person,
 * how healthy the stock is, and how full the freezers are.
 */
export async function labOverview(
  orgId: string,
  userId: string,
  can: { approve: boolean; prepare: boolean }
) {
  const [byStatus, [mine], stock, tree] = await Promise.all([
    db
      .select({ status: biobankRequests.status, n: sql<number>`count(*)::int` })
      .from(biobankRequests)
      .where(eq(biobankRequests.organizationId, orgId))
      .groupBy(biobankRequests.status),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(biobankRequests)
      .where(
        and(
          eq(biobankRequests.organizationId, orgId),
          eq(biobankRequests.requestedBy, userId),
          eq(biobankRequests.status, "ready")
        )
      ),
    listInventory(orgId),
    getLocationTree(orgId),
  ]);
  const status = (s: string) => byStatus.find((r) => r.status === s)?.n ?? 0;

  // Every tracked item in exactly one bucket, worst first.
  const health = { out: 0, expired: 0, low: 0, expiring: 0, ok: 0, untracked: 0 };
  const now = new Date();
  const attention: { name: string; href: string; kind: "out" | "expired" | "low" | "expiring"; quantity: string; unit: string }[] = [];
  for (const { item, entity, typeSlug, hasMovements } of stock) {
    const alerts = evaluateStock(
      {
        name: entity.name,
        quantity: item.quantity,
        unit: item.unit,
        minThreshold: item.minThreshold,
        zeroPoint: item.zeroPoint,
        expiresAt: item.expiresAt,
        hasMovements,
      },
      now
    ).map((a) => a.kind);
    const kind = alerts.includes("out_of_stock")
      ? "out"
      : alerts.includes("expired")
        ? "expired"
        : alerts.includes("low_stock")
          ? "low"
          : alerts.includes("expiring")
            ? "expiring"
            : null;
    if (kind) {
      health[kind] += 1;
      attention.push({
        name: entity.name,
        href: `/t/${typeSlug}/${entity.displayId}`,
        kind,
        quantity: item.quantity,
        unit: item.unit,
      });
    } else if (Number(item.quantity) > 0 || hasMovements) health.ok += 1;
    else health.untracked += 1;
  }
  const order = { out: 0, expired: 1, low: 2, expiring: 3 };
  attention.sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name));

  return {
    waiting: {
      toApprove: can.approve ? status("requested") : 0,
      toPrepare: can.prepare ? status("approved") + status("processing") : 0,
      readyForMe: mine?.n ?? 0,
      out: health.out,
      expired: health.expired,
      low: health.low,
      expiring: health.expiring,
    },
    health,
    attention: attention.slice(0, 6),
    freezers: freezerSummaries(tree),
  };
}

export interface FreezerSummary {
  id: string;
  name: string;
  kind: string;
  boxes: number;
  wells: number;
  used: number;
  items: number;
}

/** Each freezer (or, without any, each top-level place) and how full it is. */
function freezerSummaries(tree: LocationNode[]): FreezerSummary[] {
  const all: LocationNode[] = [];
  const walk = (nodes: LocationNode[]) => nodes.forEach((n) => (all.push(n), walk(n.children)));
  walk(tree);
  const freezers = all.filter((n) => n.kind === "freezer");
  const picked = freezers.length ? freezers : tree;
  return picked.slice(0, 6).map((f) => {
    let boxes = 0;
    let wells = 0;
    let used = 0;
    let items = 0;
    const visit = (n: LocationNode) => {
      items += n.itemCount;
      if (n.gridRows && n.gridCols) {
        boxes += 1;
        wells += n.gridRows * n.gridCols;
        used += Math.min(n.itemCount, n.gridRows * n.gridCols);
      }
      n.children.forEach(visit);
    };
    visit(f);
    return { id: f.id, name: f.name, kind: f.kind, boxes, wells, used, items };
  });
}
