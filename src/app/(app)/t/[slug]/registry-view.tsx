"use client";

import { EmptyState } from "@/components/empty-state";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MapPin } from "lucide-react";
import { toast } from "sonner";
import type { FieldDef } from "@/db/schema/lims";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import dynamic from "next/dynamic";
import { DialogLoading } from "@/components/dialog-loading";

// The register and import dialogs (and the CSV parser) download the first time
// someone opens them, not with every list page.
// Browser-only: the form reads browser settings as it mounts, and ?new=1 can
// mount it on the first render, so the server shows the spinner in its place.
const EntityDialog = dynamic(() => import("@/components/entity-dialog").then((m) => m.EntityDialog), {
  ssr: false,
  loading: DialogLoading,
});
const CsvImportDialog = dynamic(() => import("@/components/csv-import-dialog").then((m) => m.CsvImportDialog), { loading: DialogLoading });
import { formatFieldValue } from "@/lib/format-field";
import { PageHeader } from "@/components/page-header";
import { saveViewAction, deleteViewAction } from "./view-actions";
import { exportEntitiesAction } from "./export-action";
import { PAGE_SIZE } from "@/lib/pagination";
import { useT } from "@/i18n/client";
import { kindLabel, statusLabel } from "@/i18n/labels";

function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
}: {
  label: string;
  sortKey: string;
  sort: { key: string; dir: "asc" | "desc" };
  onSort: (key: string) => void;
}) {
  const active = sort.key === sortKey;
  const t = useT();
  return (
    <TableHead>
      <button
        onClick={() => onSort(sortKey)}
        className="inline-flex items-center gap-1 hover:text-foreground"
        aria-label={t("registry.sortBy", { label })}
      >
        {label}
        <span className={active ? "" : "opacity-0 group-hover:opacity-40"}>
          {active ? (sort.dir === "asc" ? "↑" : "↓") : "↕"}
        </span>
      </button>
    </TableHead>
  );
}

export interface RegistryRow {
  id: string;
  displayId: string;
  name: string;
  status: string;
  data: Record<string, unknown>;
  locationId: string | null;
  locationName: string | null;
  createdAt: string;
}

export interface RegistryType {
  id: string;
  name: string;
  slug: string;
  color: string | null;
  fields: FieldDef[];
  isInventory: boolean;
}

export interface LocationOption {
  id: string;
  name: string;
  kind: string;
  parentId: string | null;
  mirrorOfId: string | null;
  gridRows: number | null;
  gridCols: number | null;
}

export interface SavedView {
  id: string;
  name: string;
  query: Record<string, string>;
}

export function RegistryView({
  type,
  rows,
  total,
  page,
  locations,
  views,
  filters,
  canWrite,
  openNew = false,
}: {
  type: RegistryType;
  rows: RegistryRow[];
  total: number;
  page: number;
  locations: LocationOption[];
  views: SavedView[];
  filters: { q: string; status: string; locationId: string; sort: string; dir: "asc" | "desc" };
  canWrite: boolean;
  /** Open the register form on arrival (`?new=1`). */
  openNew?: boolean;
}) {
  const router = useRouter();
  const t = useT();
  const [search, setSearch] = useState(filters.q);
  const [dialogOpen, setDialogOpen] = useState(openNew && canWrite);
  const [importOpen, setImportOpen] = useState(false);
  // Off the first load, but fetched once the page is idle: ready on first click,
  // and cached by the service worker so registering still works offline.
  useEffect(() => {
    const load = () => {
      void import("@/components/entity-dialog");
      void import("@/components/csv-import-dialog");
    };
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(load, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(load, 2000);
    return () => clearTimeout(id);
  }, []);
  // Mounted from the first open on, so closing animates and the form keeps its place.
  const [dialogUsed, setDialogUsed] = useState(openNew && canWrite);
  // Drop ?new=1 once it has done its job, so a reload or Back doesn't reopen the form.
  useEffect(() => {
    if (!openNew) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("new");
    window.history.replaceState(null, "", url);
  }, [openNew]);
  const [importUsed, setImportUsed] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [viewName, setViewName] = useState("");
  const [pending, startTransition] = useTransition();

  // Sorting and paging live in the URL and are applied by the database, so a
  // sorted registry is the whole registry — not whichever rows happen to be on
  // screen — and the view is linkable and savable.
  const sort = { key: filters.sort || "createdAt", dir: filters.dir };

  // Only the first four custom fields get their own column; the rest live on the detail page.
  const columns = useMemo(() => type.fields.slice(0, 4), [type.fields]);

  const query = useMemo(
    () => ({
      ...(search ? { q: search } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.locationId ? { locationId: filters.locationId } : {}),
      ...(filters.sort ? { sort: filters.sort, dir: filters.dir } : {}),
    }),
    [search, filters.status, filters.locationId, filters.sort, filters.dir]
  );

  function navigate(next: Record<string, string>) {
    startTransition(() => {
      const params = new URLSearchParams(Object.entries(next).filter(([, v]) => v));
      router.replace(`/t/${type.slug}${params.size ? `?${params}` : ""}`);
    });
  }

  function applySearch(value: string) {
    setSearch(value);
    // Any change to the filters puts you back on page one; staying on page 7 of
    // a different result set shows an empty table.
    navigate({ ...query, q: value, page: "" });
  }

  function toggleSort(key: string) {
    const dir = sort.key === key && sort.dir === "asc" ? "desc" : "asc";
    navigate({ ...query, sort: key, dir, page: "" });
  }

  async function saveCurrentView() {
    if (!viewName.trim()) return;
    const result = await saveViewAction(type.slug, viewName, query);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(t("registry.viewSaved", { name: viewName.trim() }));
    setViewDialogOpen(false);
    setViewName("");
    router.refresh();
  }

  function applyView(view: SavedView) {
    setSearch(view.query.q ?? "");
    navigate({ ...view.query, page: "" });
  }

  async function removeView(view: SavedView) {
    const result = await deleteViewAction(type.slug, view.id);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(t("registry.viewDeleted"));
    router.refresh();
  }

  const exportHeaders = ["id", "name", "status", "location", ...type.fields.map((f) => f.label)];

  function exportCell(r: RegistryRow, f: FieldDef) {
    const v = r.data[f.key];
    if (v === null || v === undefined) return "";
    return Array.isArray(v) ? v.join("|") : String(v);
  }

  /** Always exports every matching record, not just the page on screen. */
  async function fetchAllRows() {
    const result = await exportEntitiesAction(type.slug, {
      q: filters.q,
      status: filters.status,
      locationId: filters.locationId,
      sort: filters.sort,
      dir: filters.dir,
    });
    if (result.truncated) {
      toast.warning(t("registry.exportTruncated", { count: result.rows.length, total: result.total }));
    }
    return result.rows as RegistryRow[];
  }

  async function exportExcel() {
    setExporting(true);
    try {
      const all = await fetchAllRows();
      const { toXlsxBlob, downloadBlob } = await import("@/lib/spreadsheet");
      const blob = await toXlsxBlob(
        type.name,
        exportHeaders,
        all.map((r) => [
          r.displayId,
          r.name,
          r.status,
          r.locationName ?? "",
          ...type.fields.map((f) => exportCell(r, f)),
        ])
      );
      downloadBlob(blob, `${type.slug}-export.xlsx`);
      toast.success(t("registry.exportedExcel", { count: all.length }));
    } finally {
      setExporting(false);
    }
  }

  async function exportCsv() {
    setExporting(true);
    const all = await fetchAllRows();
    const headers = exportHeaders;
    const lines = all.map((r) =>
      [
        r.displayId,
        r.name,
        r.status,
        r.locationName ?? "",
        ...type.fields.map((f) => {
          const v = r.data[f.key];
          if (v === null || v === undefined) return "";
          return Array.isArray(v) ? v.join("|") : String(v);
        }),
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(",")
    );
    const blob = new Blob([[headers.join(","), ...lines].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${type.slug}-export.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExporting(false);
    toast.success(t("registry.exported", { count: all.length }));
  }

  return (
    <div className="space-y-4">
      <PageHeader
        className="print:hidden"
        title={
          <>
            <span
              className="inline-block size-3 rounded-full"
              style={{ backgroundColor: type.color ?? "#64748b" }}
            />
            {type.name}
          </>
        }
        description={
          total === 0
            ? t("registry.noRecords")
            : t("registry.range", {
                from: (page - 1) * PAGE_SIZE + 1,
                to: (page - 1) * PAGE_SIZE + rows.length,
                total,
                count: total,
              })
        }
        actions={
          <>
          {canWrite && (
            <Button variant="outline" onClick={() => {
                setImportUsed(true);
                setImportOpen(true);
              }}>
              {t("registry.import")}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" disabled={rows.length === 0 || exporting}>
                {exporting ? t("registry.exporting") : t("registry.export")}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={exportExcel}>{t("registry.excel")}</DropdownMenuItem>
              <DropdownMenuItem onClick={exportCsv}>{t("registry.csv")}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => window.print()}>{t("registry.print")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {canWrite && (
            <Button
              onClick={() => {
                setDialogUsed(true);
                setDialogOpen(true);
              }}
            >
              {t("registry.register", { type: type.name })}
            </Button>
          )}
          </>
        }
      >
        <Input
          placeholder={t("registry.searchPlaceholder")}
          value={search}
          onChange={(e) => applySearch(e.target.value)}
          className="max-w-xs"
        />
        <select
          value={filters.status}
          onChange={(e) => navigate({ ...query, status: e.target.value })}
          className="h-9 rounded-md border bg-background px-2 text-sm"
          aria-label={t("registry.filterStatus")}
        >
          <option value="">{t("registry.anyStatus")}</option>
          {["active", "in-use", "depleted", "archived"].map((s) => (
            <option key={s} value={s}>
              {statusLabel(t, s)}
            </option>
          ))}
        </select>
        <select
          value={filters.locationId}
          onChange={(e) => navigate({ ...query, locationId: e.target.value })}
          className="h-9 max-w-[14rem] rounded-md border bg-background px-2 text-sm"
          aria-label={t("registry.filterLocation")}
        >
          <option value="">{t("registry.anywhere")}</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} ({kindLabel(t, l.kind)})
            </option>
          ))}
        </select>
        <Button variant="ghost" size="sm" onClick={() => setViewDialogOpen(true)}>
          {t("registry.saveAsView")}
        </Button>
      </PageHeader>

      {views.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs uppercase tracking-wide text-muted-foreground">
            {t("registry.views")}
          </span>
          {views.map((view) => (
            <span
              key={view.id}
              className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs"
            >
              <button onClick={() => applyView(view)} className="hover:underline">
                {view.name}
              </button>
              <button
                onClick={() => removeView(view)}
                aria-label={t("registry.deleteView", { name: view.name })}
                className="text-muted-foreground hover:text-destructive"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Phones: one card per record — what it is and where it is, no sideways scrolling. */}
      <ul className="space-y-2 sm:hidden">
        {rows.map((row) => (
          <li key={row.id}>
            <Link
              href={`/t/${type.slug}/${row.displayId}`}
              className="block rounded-xl border border-border/70 bg-card p-3.5 shadow-[var(--shadow-soft)] active:bg-muted/60"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 font-medium leading-snug">
                  <bdi>{row.name}</bdi>
                </p>
                {row.status !== "active" && (
                  <Badge variant="outline" className="shrink-0">
                    {statusLabel(t, row.status)}
                  </Badge>
                )}
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                <span className="font-mono">{row.displayId}</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3 shrink-0" aria-hidden />
                  <bdi>{row.locationName ?? t("common.noLocation")}</bdi>
                </span>
              </p>
              {columns.length > 0 && (
                <p className="mt-1.5 truncate text-xs text-muted-foreground">
                  {columns
                    .slice(0, 2)
                    .filter((f) => row.data[f.key] !== undefined && row.data[f.key] !== null && row.data[f.key] !== "")
                    .map((f) => `${f.label}: ${formatFieldValue(f, row.data[f.key], t)}`)
                    .join(" · ")}
                </p>
              )}
            </Link>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="rounded-xl border bg-card">
            <EmptyState art="tubes" title={t("registry.empty")} hint={t("registry.emptyHint")} />
          </li>
        )}
      </ul>

      <div className="hidden overflow-x-auto rounded-xl border border-border/70 bg-card shadow-[var(--shadow-soft)] sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              <SortHeader label={t("common.id")} sortKey="displayId" sort={sort} onSort={toggleSort} />
              <SortHeader label={t("common.name")} sortKey="name" sort={sort} onSort={toggleSort} />
              <SortHeader label={t("common.status")} sortKey="status" sort={sort} onSort={toggleSort} />
              <SortHeader label={t("common.location")} sortKey="location" sort={sort} onSort={toggleSort} />
              {columns.map((f) => (
                <SortHeader
                  key={f.key}
                  label={f.label}
                  sortKey={f.key}
                  sort={sort}
                  onSort={toggleSort}
                />
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="font-mono text-xs">
                  <Link href={`/t/${type.slug}/${row.displayId}`} className="hover:underline">
                    {row.displayId}
                  </Link>
                </TableCell>
                <TableCell>
                  <Link href={`/t/${type.slug}/${row.displayId}`} className="hover:underline">
                    {row.name}
                  </Link>
                </TableCell>
                <TableCell>
                  <Badge variant={row.status === "active" ? "secondary" : "outline"}>
                    {statusLabel(t, row.status)}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">{row.locationName ?? "—"}</TableCell>
                {columns.map((f) => (
                  <TableCell key={f.key}>
                    <bdi>{formatFieldValue(f, row.data[f.key], t)}</bdi>
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={4 + columns.length} className="p-0">
                  <EmptyState art="tubes" title={t("registry.empty")} hint={t("registry.emptyHint")} />
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between gap-3 print:hidden">
          <p className="text-sm text-muted-foreground">
            {t("common.pageOf", { page, pages: Math.ceil(total / PAGE_SIZE) })}
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || pending}
              onClick={() => navigate({ ...query, page: String(page - 1) })}
            >
              {t("common.previous")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= Math.ceil(total / PAGE_SIZE) || pending}
              onClick={() => navigate({ ...query, page: String(page + 1) })}
            >
              {t("common.next")}
            </Button>
          </div>
        </div>
      )}

      <Dialog open={viewDialogOpen} onOpenChange={setViewDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("registry.saveViewTitle")}</DialogTitle>
            <DialogDescription>
              {t("registry.saveViewDesc")}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveCurrentView();
            }}
          >
            <Input
              autoFocus
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
              placeholder={t("registry.viewPlaceholder")}
              aria-label={t("registry.viewName")}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setViewDialogOpen(false)}
              >
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={!viewName.trim()}>
                {t("registry.saveView")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {dialogUsed && (
        <EntityDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          type={type}
          locations={locations}
        />
      )}
      {importUsed && (
        <CsvImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          typeSlug={type.slug}
          fields={type.fields}
        />
      )}
    </div>
  );
}
