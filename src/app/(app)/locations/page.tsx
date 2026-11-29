import { requireOrg } from "@/lib/tenant";
import { getLocationTree, getLocationContents, getLocation } from "@/lib/services/locations";
import { LocationsView } from "./locations-view";
import type { LocationNode } from "@/lib/services/locations";
import { notFoundOn404 } from "@/lib/not-found";

export default async function LocationsPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const { id: requested } = await searchParams;
  const ctx = await requireOrg();
  const tree = await getLocationTree(ctx.orgId);
  // Nothing picked yet: open the first freezer rather than an empty panel,
  // since that's where people look first.
  const id = requested ?? (findFirst(tree, (n) => n.kind === "freezer") ?? tree[0])?.id;

  let selected = null;
  if (id) {
    const [location, contents] = await Promise.all([
      getLocation(ctx.orgId, id).catch(notFoundOn404),
      getLocationContents(ctx.orgId, id),
    ]);
    selected = {
      id: location.id,
      name: location.name,
      kind: location.kind,
      gridRows: location.gridRows,
      gridCols: location.gridCols,
      contents,
      children: findNode(tree, location.id)?.children ?? [],
    };
  }

  return <LocationsView tree={tree} selected={selected} />;
}

function findNode(nodes: LocationNode[], id: string): LocationNode | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    const inner = findNode(n.children, id);
    if (inner) return inner;
  }
  return null;
}

function findFirst(nodes: LocationNode[], match: (n: LocationNode) => boolean): LocationNode | null {
  for (const n of nodes) {
    if (match(n)) return n;
    const inner = findFirst(n.children, match);
    if (inner) return inner;
  }
  return null;
}
