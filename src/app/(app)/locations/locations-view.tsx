"use client";

import { EmptyState } from "@/components/empty-state";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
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
  Pencil,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { LocationPicker } from "@/components/location-picker";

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
import {
  createLocationAction,
  deleteLocationAction,
  assignPositionAction,
  updateLocationAction,
  pairBackupAction,
  unpairBackupAction,
} from "./actions";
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
  const [editOpen, setEditOpen] = useState(false);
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
                <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setEditOpen(true)}>
                  <Pencil className="size-4" />
                  {t("common.edit")}
                </Button>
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
              </div>
            </CardHeader>
            <CardContent>
              <BackupBar tree={tree} selected={selected} />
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
      {selected && (
        <EditLocationDialog
          // Fresh form for each place opened.
          key={selected.id}
          open={editOpen}
          onOpenChange={setEditOpen}
          tree={tree}
          location={selected}
        />
      )}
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
  // Racks and boxes start folded, unless what's open is inside them.
  const [open, setOpen] = useState(
    () => !FOLDED_KINDS.has(node.kind) || (selectedId != null && selectedId !== node.id && contains(node, selectedId))
  );
  const hasChildren = node.children.length > 0;
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <li>
      <div className="flex items-center" style={{ paddingInlineStart: `${depth * 14}px` }}>
      {hasChildren ? (
        <button
          type="button"
          aria-label={node.name}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
        >
          <Chevron className={cn("size-3.5", !open && "rtl:-scale-x-100")} />
        </button>
      ) : (
        <span className="size-6 shrink-0" />
      )}
      <Link
        href={`/locations?id=${node.id}`}
        className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted ${
          selectedId === node.id ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : ""
        }`}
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
      </div>
      {hasChildren && open && (
        <ul>
          {node.children.map((child) => (
            <TreeNode key={child.id} node={child} depth={depth + 1} selectedId={selectedId} />
          ))}
        </ul>
      )}
    </li>
  );
}

const FOLDED_KINDS = new Set(["rack", "box"]);

function contains(node: LocationNode, id: string): boolean {
  return node.children.some((c) => c.id === id || contains(c, id));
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
              {/* Numbered within this box, 1 at A1 — not the record's lab-wide number. */}
              {row * cols + c + 1}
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

/**
 * Where this place stands in a main/backup freezer pair: which place it
 * copies, which place copies it, or — for a freezer with neither — the way
 * to give it a backup.
 */
function BackupBar({ tree, selected }: { tree: LocationNode[]; selected: { id: string; name: string; kind: string } }) {
  const router = useRouter();
  const t = useT();
  const [open, setOpen] = useState(false);
  const places = flatPlaces(tree);
  const self = places.find((p) => p.id === selected.id);
  const original = self?.mirrorOfId ? places.find((p) => p.id === self.mirrorOfId) : undefined;
  const copy = places.find((p) => p.mirrorOfId === selected.id);

  async function stop() {
    const result = await unpairBackupAction(selected.id);
    if (result.error) toast.error(result.error);
    else {
      toast.success(t("storage.backupStopped"));
      router.refresh();
    }
  }

  if (!original && !copy && selected.kind !== "freezer") return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-dashed px-3 py-2 text-sm">
      <Snowflake className="size-4 text-primary" />
      {original ? (
        <Link href={`/locations?id=${original.id}`} className="hover:underline">
          {t("storage.backupOf", { name: original.name })}
        </Link>
      ) : copy ? (
        <Link href={`/locations?id=${copy.id}`} className="hover:underline">
          {t("storage.backedUpIn", { name: copy.name })}
        </Link>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          {t("storage.makeBackup")}
        </Button>
      )}
      {original && selected.kind === "freezer" && (
        <Button size="sm" variant="ghost" className="ms-auto text-muted-foreground" onClick={stop}>
          {t("storage.stopBackup")}
        </Button>
      )}
      {!original && !copy && (
        <PairBackupDialog open={open} onOpenChange={setOpen} main={selected} places={places} />
      )}
    </div>
  );
}

function PairBackupDialog({
  open,
  onOpenChange,
  main,
  places,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  main: { id: string; name: string };
  places: LocationNode[];
}) {
  const router = useRouter();
  const t = useT();
  // Free freezers: not this one, not a backup already, and with no backup of their own.
  const candidates = places.filter(
    (p) =>
      p.kind === "freezer" &&
      p.id !== main.id &&
      !p.mirrorOfId &&
      !places.some((q) => q.mirrorOfId === p.id)
  );
  const [mode, setMode] = useState<"existing" | "new">(candidates.length ? "existing" : "new");
  const [backupId, setBackupId] = useState(candidates[0]?.id ?? "");
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    const result = await pairBackupAction(main.id, mode === "existing" ? { backupId } : { name });
    setPending(false);
    if (result.error) {
      const fieldErrors = Object.values(result.fieldErrors ?? {});
      toast.error(fieldErrors.length > 0 ? fieldErrors.join(" · ") : result.error);
      return;
    }
    toast.success(t("storage.backupPaired", { count: result.value?.created ?? 0 }));
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("storage.backupTitle", { name: main.name })}</DialogTitle>
          <DialogDescription>{t("storage.backupDesc", { name: main.name })}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={mode === "existing" ? "secondary" : "outline"}
              disabled={candidates.length === 0}
              onClick={() => setMode("existing")}
            >
              {t("storage.backupExisting")}
            </Button>
            <Button type="button" size="sm" variant={mode === "new" ? "secondary" : "outline"} onClick={() => setMode("new")}>
              {t("storage.backupNew")}
            </Button>
          </div>
          {mode === "existing" ? (
            candidates.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("storage.noOtherFreezer")}</p>
            ) : (
              <Select value={backupId} onValueChange={setBackupId}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {candidates.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )
          ) : (
            <div className="space-y-2">
              <Label htmlFor="backup-name">{t("storage.backupNewName")}</Label>
              <Input id="backup-name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending || (mode === "existing" && !backupId)}>
              {pending ? t("common.saving") : t("common.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function flatPlaces(nodes: LocationNode[]): LocationNode[] {
  return nodes.flatMap((n) => [n, ...flatPlaces(n.children)]);
}

/** Rename a place, or move it with everything inside — say into a backup freezer. */
function EditLocationDialog({
  open,
  onOpenChange,
  tree,
  location,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tree: LocationNode[];
  location: { id: string; name: string };
}) {
  const router = useRouter();
  const t = useT();
  const places = flatPlaces(tree);
  const currentParent = places.find((p) => p.id === location.id)?.parentId ?? null;
  const [name, setName] = useState(location.name);
  const [parentId, setParentId] = useState<string | null>(currentParent);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    const result = await updateLocationAction(location.id, { name, parentId });
    setPending(false);
    if (result.error) {
      const fieldErrors = Object.values(result.fieldErrors ?? {});
      toast.error(fieldErrors.length > 0 ? fieldErrors.join(" · ") : result.error);
      return;
    }
    toast.success(t("storage.saved"));
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("storage.editTitle", { name: location.name })}</DialogTitle>
          <DialogDescription>{t("storage.editDesc")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="loc-edit-name">{t("common.name")}</Label>
            <Input id="loc-edit-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="loc-edit-parent">{t("storage.inside")}</Label>
            <LocationPicker
              id="loc-edit-parent"
              locations={places}
              value={parentId}
              onChange={setParentId}
              noneLabel={t("storage.topLevel")}
              exclude={location.id}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? t("common.saving") : t("common.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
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
              <LocationPicker
                id="loc-parent"
                locations={flatPlaces(tree)}
                value={parentId === ROOT ? null : parentId}
                onChange={(next) => setParentId(next ?? ROOT)}
                noneLabel={t("storage.topLevel")}
              />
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
