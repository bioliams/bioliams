"use client";

import { EmptyState } from "@/components/empty-state";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useT } from "@/i18n/client";
import { kindLabel } from "@/i18n/labels";
import { PageHeader } from "@/components/page-header";
import type { LocationNode, LocationKind } from "@/lib/services/locations";
import {
  Building2,
  DoorOpen,
  Snowflake,
  Rows3,
  Grid3x3,
  Package,
  Trash2,
} from "lucide-react";

const KIND_ICONS: Record<LocationKind, React.ComponentType<{ className?: string }>> = {
  site: Building2,
  room: DoorOpen,
  freezer: Snowflake,
  shelf: Rows3,
  rack: Grid3x3,
  box: Package,
};
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createLocationAction, deleteLocationAction, assignPositionAction } from "./actions";
import { MAX_GRID_COLS, MAX_GRID_ROWS, wellLabel } from "@/lib/well";

const KINDS: LocationKind[] = ["site", "room", "freezer", "shelf", "rack", "box"];
const ROOT = "__root__";

export interface SelectedLocation {
  id: string;
  name: string;
  kind: string;
  gridRows: number | null;
  gridCols: number | null;
  contents: {
    id: string;
    displayId: string;
    name: string;
    positionRow: number | null;
    positionCol: number | null;
    typeSlug: string;
    typeName: string;
    typeColor: string | null;
  }[];
  /** What's directly inside, for freezers, racks and shelves. */
  children: LocationNode[];
}

export function LocationsView({
  tree,
  selected,
}: {
  tree: LocationNode[];
  selected: SelectedLocation | null;
}) {
  const router = useRouter();
  const t = useT();
  const [addOpen, setAddOpen] = useState(false);
  // Deleting a place asks twice: the first click arms it, the second does it.
  const [armed, setArmed] = useState<string | null>(null);

  async function handleDelete(id: string, name: string) {
    if (armed !== id) {
      setArmed(id);
      setTimeout(() => setArmed((a) => (a === id ? null : a)), 4000);
      return;
    }
    const result = await deleteLocationAction(id);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(t("storage.deleted", { name }));
    router.replace("/locations");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("storage.title")}
        description={t("storage.description")}
        actions={<Button onClick={() => setAddOpen(true)}>{t("storage.add")}</Button>}
      />

      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("storage.hierarchy")}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {tree.length === 0 ? (
              <EmptyState compact art="box" title={t("storage.none")} />
            ) : (
              <ul className="space-y-1">
                {tree.map((node) => (
                  <TreeNode key={node.id} node={node} depth={0} selectedId={selected?.id} />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {selected ? (
          // On phones the open location comes first; the tree to move around sits below it.
          <Card className="max-lg:order-first">
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="flex items-baseline gap-2 text-lg">
                  {selected.name}
                  <span className="text-sm font-normal text-muted-foreground">{kindLabel(t, selected.kind)}</span>
                </CardTitle>
                <Button
                  variant={armed === selected.id ? "destructive" : "ghost"}
                  size="sm"
                  className={armed === selected.id ? "" : "text-muted-foreground hover:text-red-600"}
                  onClick={() => handleDelete(selected.id, selected.name)}
                >
                  <Trash2 className="size-4" />
                  {armed === selected.id ? t("storage.confirmDelete") : t("common.delete")}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {selected.gridRows && selected.gridCols ? (
                <BoxGrid selected={selected} />
              ) : (
                <div className="space-y-5">
                  {selected.children.length > 0 && <ChildTiles nodes={selected.children} />}
                  {(selected.contents.length > 0 || selected.children.length === 0) && (
                    <ContentsList selected={selected} />
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-0">
              <EmptyState art="box" title={t("storage.pick")} hint={t("storage.pickHint")} />
            </CardContent>
          </Card>
        )}
      </div>

      <AddLocationDialog open={addOpen} onOpenChange={setAddOpen} tree={tree} />
    </div>
  );
}

function TreeNode({
  node,
  depth,
  selectedId,
}: {
  node: LocationNode;
  depth: number;
  selectedId?: string;
}) {
  const t = useT();
  return (
    <li>
      <Link
        href={`/locations?id=${node.id}`}
        className={`flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted ${
          selectedId === node.id ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : ""
        }`}
        style={{ paddingInlineStart: `${depth * 14 + 8}px` }}
        title={`${node.name} — ${kindLabel(t, node.kind)}`}
      >
        {(() => {
          const Icon = KIND_ICONS[node.kind];
          return (
            <Icon
              className={`size-3.5 shrink-0 ${selectedId === node.id ? "text-primary" : "text-muted-foreground"}`}
            />
          );
        })()}
        <span className="min-w-0 truncate">{node.name}</span>
        {node.itemCount > 0 && (
          <span className="ms-auto shrink-0 rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">
            {t.num(node.itemCount)}
          </span>
        )}
      </Link>
      {node.children.length > 0 && (
        <ul>
          {node.children.map((child) => (
            <TreeNode key={child.id} node={child} depth={depth + 1} selectedId={selectedId} />
          ))}
        </ul>
      )}
    </li>
  );
}

function ContentsList({ selected }: { selected: SelectedLocation }) {
  const t = useT();
  if (selected.contents.length === 0) {
    return <EmptyState compact art="box" title={t("storage.nothingHere")} />;
  }
  return (
    <ul className="divide-y rounded-lg border text-sm">
      {selected.contents.map((c) => (
        <li key={c.id}>
          <Link
            href={`/t/${c.typeSlug}/${c.displayId}`}
            className="flex items-center gap-2.5 px-3 py-2 transition-colors hover:bg-muted/50"
          >
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: c.typeColor ?? "#64748b" }} />
            <span className="min-w-0 flex-1 truncate">{c.name}</span>
            <span className="font-mono text-xs text-muted-foreground">{c.displayId}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** What a freezer, rack or shelf holds, drawn as tiles you can step into. */
function ChildTiles({ nodes }: { nodes: LocationNode[] }) {
  const t = useT();
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {nodes.map((n) => {
        const Icon = KIND_ICONS[n.kind as LocationKind] ?? Package;
        const wells = n.gridRows && n.gridCols ? n.gridRows * n.gridCols : null;
        const fill = wells ? Math.min(1, n.itemCount / wells) : null;
        const inside = countDeep(n);
        return (
          <Link
            key={n.id}
            href={`/locations?id=${n.id}`}
            className="lift group rounded-xl border bg-card p-4"
          >
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-4.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{n.name}</p>
                <p className="text-xs text-muted-foreground">
                  {kindLabel(t, n.kind)}
                  {n.children.length > 0 && <> · {t("storage.holds", { count: n.children.length })}</>}
                </p>
              </div>
            </div>
            {wells !== null && fill !== null ? (
              <div className="mt-4 space-y-1.5">
                <MiniBox rows={n.gridRows!} cols={n.gridCols!} filled={n.itemCount} />
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{t("storage.wellsUsed", { used: n.itemCount, total: wells })}</span>
                  <span className="tabular-nums">{t.pct(fill)}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[var(--brand-2)] to-primary"
                    style={{ width: `${Math.max(fill * 100, fill > 0 ? 4 : 0)}%` }}
                  />
                </div>
              </div>
            ) : (
              <p className="mt-4 text-xs text-muted-foreground">{t("storage.itemsInside", { count: inside })}</p>
            )}
          </Link>
        );
      })}
    </div>
  );
}

/** A glance at a box: how full it is, drawn as dots — not which wells. */
function MiniBox({ rows, cols, filled }: { rows: number; cols: number; filled: number }) {
  const shownRows = Math.min(rows, 6);
  const shownCols = Math.min(cols, 12);
  const total = shownRows * shownCols;
  const on = Math.round((filled / (rows * cols)) * total);
  return (
    <div
      className="grid gap-[3px]"
      style={{ gridTemplateColumns: `repeat(${shownCols}, minmax(0, 1fr))` }}
      aria-hidden
    >
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={i < on ? "aspect-square rounded-full bg-primary/70" : "aspect-square rounded-full bg-muted"}
        />
      ))}
    </div>
  );
}

function countDeep(n: LocationNode): number {
  return n.itemCount + n.children.reduce((sum, c) => sum + countDeep(c), 0);
}

/**
 * A box as it looks with the lid off: each well a tube seen from above,
 * coloured by what's in it. Clicking a tube opens its record; taking it out
 * of the well is a deliberate step in the list below.
 */
function BoxGrid({ selected }: { selected: SelectedLocation }) {
  const router = useRouter();
  const t = useT();
  const rows = selected.gridRows!;
  const cols = selected.gridCols!;

  const occupancy = new Map<string, SelectedLocation["contents"][number]>();
  const unplaced: SelectedLocation["contents"] = [];
  for (const item of selected.contents) {
    if (item.positionRow != null && item.positionCol != null) {
      occupancy.set(`${item.positionRow}:${item.positionCol}`, item);
    } else {
      unplaced.push(item);
    }
  }
  const placed = [...occupancy.values()].sort(
    (a, b) => a.positionRow! - b.positionRow! || a.positionCol! - b.positionCol!
  );
  const types = new Map<string, { name: string; color: string; n: number }>();
  for (const c of selected.contents) {
    const prev = types.get(c.typeSlug);
    types.set(c.typeSlug, { name: c.typeName, color: c.typeColor ?? "#64748b", n: (prev?.n ?? 0) + 1 });
  }
  const free = rows * cols - occupancy.size;

  async function clearWell(entityId: string) {
    const result = await assignPositionAction(entityId, selected.id, null, null);
    if (result.error) toast.error(result.error);
    else {
      toast.success(t("storage.removedFromWell"));
      router.refresh();
    }
  }

  async function placeInWell(entityId: string, row: number, col: number) {
    const result = await assignPositionAction(entityId, selected.id, row, col);
    if (result.error) toast.error(result.fieldErrors?.position ?? result.error);
    else {
      toast.success(t("storage.placedAt", { well: wellLabel(row, col) }));
      router.refresh();
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        <span className="font-medium text-foreground tabular-nums">
          {t("storage.wellsUsed", { used: occupancy.size, total: rows * cols })}
        </span>
        <span>{t("storage.wellsFree", { count: free })}</span>
        {[...types.values()].map((ty) => (
          <span key={ty.name} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: ty.color }} />
            {ty.name} <span className="tabular-nums">({t.num(ty.n)})</span>
          </span>
        ))}
      </div>

      {/* A box reads A1 top-left in every language — it's the physical layout. */}
      <div className="overflow-x-auto" dir="ltr">
        <div className="inline-block rounded-2xl border bg-gradient-to-b from-muted/40 to-muted/10 p-3 shadow-inner sm:p-4">
          <div
            className="grid w-fit gap-1.5"
            style={{ gridTemplateColumns: `1.25rem repeat(${cols}, 2.4rem)` }}
          >
            <div />
            {Array.from({ length: cols }, (_, c) => (
              <div key={`h${c}`} className="text-center text-[10px] font-medium text-muted-foreground">
                {c + 1}
              </div>
            ))}
            {Array.from({ length: rows }, (_, r) => (
              <FragmentRow key={`r${r}`} row={r} cols={cols} occupancy={occupancy} />
            ))}
          </div>
        </div>
      </div>

      {placed.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("storage.inThisBox")}</p>
          <ul className="divide-y rounded-lg border text-sm">
            {placed.map((item) => (
              <li key={item.id} className="flex items-center gap-2.5 px-3 py-1.5">
                <span className="w-9 font-mono text-xs font-semibold text-muted-foreground" dir="ltr">
                  {wellLabel(item.positionRow!, item.positionCol!)}
                </span>
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.typeColor ?? "#64748b" }} />
                <Link href={`/t/${item.typeSlug}/${item.displayId}`} className="min-w-0 flex-1 truncate hover:underline">
                  {item.name}
                </Link>
                <span className="hidden font-mono text-xs text-muted-foreground sm:inline">{item.displayId}</span>
                <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" onClick={() => clearWell(item.id)}>
                  {t("storage.takeOut")}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {unplaced.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("storage.unplaced")}</p>
          <ul className="space-y-1 text-sm">
            {unplaced.map((item) => (
              <li key={item.id} className="flex items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">{item.displayId}</span>
                <span className="flex-1">{item.name}</span>
                <PlacePicker
                  rows={rows}
                  cols={cols}
                  occupancy={occupancy}
                  onPlace={(r, c) => placeInWell(item.id, r, c)}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function FragmentRow({
  row,
  cols,
  occupancy,
}: {
  row: number;
  cols: number;
  occupancy: Map<string, SelectedLocation["contents"][number]>;
}) {
  const t = useT();
  return (
    <>
      <div className="flex items-center justify-end pe-1 text-[10px] font-medium text-muted-foreground">
        {String.fromCharCode(65 + row)}
      </div>
      {Array.from({ length: cols }, (_, c) => {
        const item = occupancy.get(`${row}:${c}`);
        const label = wellLabel(row, c);
        if (!item) {
          return (
            <div
              key={`${row}:${c}`}
              title={`${label} — ${t("storage.empty")}`}
              className="flex aspect-square items-center justify-center rounded-full border border-dashed border-border/80 bg-background/60"
            >
              <span className="size-1 rounded-full bg-border" />
            </div>
          );
        }
        const color = item.typeColor ?? "#64748b";
        return (
          <Link
            key={`${row}:${c}`}
            href={`/t/${item.typeSlug}/${item.displayId}`}
            title={`${label} — ${item.displayId} ${item.name}`}
            aria-label={`${label}: ${item.name}`}
            className="well-pop group relative flex aspect-square items-center justify-center rounded-full shadow-sm ring-2 ring-white/70 transition-transform hover:z-10 hover:scale-110 dark:ring-black/30"
            style={{
              animationDelay: `${(row * cols + c) * 6}ms`,
              background: `radial-gradient(circle at 35% 30%, color-mix(in oklab, ${color} 45%, white) 0%, ${color} 55%, color-mix(in oklab, ${color} 70%, black) 100%)`,
            }}
          >
            <span className="text-[9px] font-semibold text-white/90 drop-shadow">
              {item.displayId.split("-")[1]?.replace(/^0+/, "") ?? ""}
            </span>
          </Link>
        );
      })}
    </>
  );
}

function PlacePicker({
  rows,
  cols,
  occupancy,
  onPlace,
}: {
  rows: number;
  cols: number;
  occupancy: Map<string, unknown>;
  onPlace: (row: number, col: number) => void;
}) {
  const t = useT();
  const free: { row: number; col: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!occupancy.has(`${r}:${c}`)) free.push({ row: r, col: c });
    }
  }
  if (free.length === 0)
    return <span className="text-xs text-muted-foreground">{t("storage.boxFull")}</span>;

  return (
    <Select
      onValueChange={(value) => {
        const [r, c] = value.split(":").map(Number);
        onPlace(r, c);
      }}
    >
      <SelectTrigger size="sm" className="w-28">
        <SelectValue placeholder={t("storage.place")} />
      </SelectTrigger>
      <SelectContent>
        {free.slice(0, 100).map((pos) => (
          <SelectItem key={`${pos.row}:${pos.col}`} value={`${pos.row}:${pos.col}`}>
            {wellLabel(pos.row, pos.col)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function flatten(nodes: LocationNode[], depth = 0): { id: string; label: string }[] {
  return nodes.flatMap((n) => [
    { id: n.id, label: `${"— ".repeat(depth)}${n.name}` },
    ...flatten(n.children, depth + 1),
  ]);
}

function AddLocationDialog({
  open,
  onOpenChange,
  tree,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tree: LocationNode[];
}) {
  const router = useRouter();
  const t = useT();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<LocationKind>("box");
  const [parentId, setParentId] = useState<string>(ROOT);
  const [gridRows, setGridRows] = useState("9");
  const [gridCols, setGridCols] = useState("9");
  const [rackGrid, setRackGrid] = useState(false);
  const gridded = kind === "box" || (kind === "rack" && rackGrid);
  const [pending, setPending] = useState(false);

  const options = flatten(tree);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    const result = await createLocationAction({
      name,
      kind,
      parentId: parentId === ROOT ? null : parentId,
      gridRows: gridded ? Number(gridRows) : null,
      gridCols: gridded ? Number(gridCols) : null,
    });
    setPending(false);
    if (result.error) {
      const fieldErrors = Object.values(result.fieldErrors ?? {});
      toast.error(fieldErrors.length > 0 ? fieldErrors.join(" · ") : result.error);
      return;
    }
    toast.success(t("storage.created"));
    setName("");
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("storage.dialogTitle")}</DialogTitle>
          <DialogDescription>
            {t("storage.dialogDesc")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="loc-name">{t("common.name")}</Label>
            <Input id="loc-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="loc-kind">{t("storage.kind")}</Label>
              <Select value={kind} onValueChange={(v) => setKind(v as LocationKind)}>
                <SelectTrigger id="loc-kind" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {kindLabel(t, k)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="loc-parent">{t("storage.parent")}</Label>
              <Select value={parentId} onValueChange={setParentId}>
                <SelectTrigger id="loc-parent" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ROOT}>{t("storage.topLevel")}</SelectItem>
                  {options.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {kind === "rack" && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={rackGrid} onCheckedChange={(v) => setRackGrid(v === true)} />
              {t("storage.rackGrid")}
            </label>
          )}
          {gridded && (
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="loc-rows">{t("storage.rows")}</Label>
                <Input
                  id="loc-rows"
                  type="number"
                  min={1}
                  max={MAX_GRID_ROWS}
                  value={gridRows}
                  onChange={(e) => setGridRows(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="loc-cols">{t("storage.columns")}</Label>
                <Input
                  id="loc-cols"
                  type="number"
                  min={1}
                  max={MAX_GRID_COLS}
                  value={gridCols}
                  onChange={(e) => setGridCols(e.target.value)}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? t("storage.creating") : t("common.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
