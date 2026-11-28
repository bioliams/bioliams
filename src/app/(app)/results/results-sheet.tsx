"use client";

import { EmptyState } from "@/components/empty-state";
import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Pencil, Upload } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  FlagMark,
  rangeText,
  ResultsDialog,
  type AnalyteOption,
} from "@/components/results-dialog";
import { flagResult } from "@/lib/result-flag";
import { exportResultsAction, importResultsAction } from "./actions";
import { useT } from "@/i18n/client";

interface Row {
  id: string;
  displayId: string;
  name: string;
  values: Record<string, string>;
}

/**
 * The lab's results worksheet: one row per record, one column per analyte —
 * the same shape as the Excel file it downloads and imports.
 */
export function ResultsSheet({
  types,
  typeSlug,
  query,
  showAll,
  analytes,
  rows,
  total,
  canWrite,
  canDefine,
}: {
  types: { slug: string; name: string }[];
  typeSlug: string;
  query: string;
  showAll: boolean;
  analytes: AnalyteOption[];
  rows: Row[];
  total: number;
  canWrite: boolean;
  canDefine: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const [editing, setEditing] = useState<Row | null>(null);
  const [search, setSearch] = useState(query);
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  // Only columns someone has filled, unless there's nothing yet to show.
  const used = analytes.filter((a) => rows.some((r) => r.values[a.id]));
  const columns = used.length ? used : analytes.slice(0, 8);

  function go(params: Record<string, string>) {
    const sp = new URLSearchParams({ type: typeSlug, ...(query ? { q: query } : {}), ...(showAll ? { all: "1" } : {}), ...params });
    for (const [k, v] of [...sp.entries()]) if (!v) sp.delete(k);
    router.push(`${pathname}?${sp.toString()}`);
  }

  function download(template: boolean) {
    startTransition(async () => {
      const { headers, rows } = await exportResultsAction(typeSlug, !template);
      const { toXlsxBlob, downloadBlob } = await import("@/lib/spreadsheet");
      const blob = await toXlsxBlob(t("results.sheetName"), headers, rows);
      downloadBlob(blob, template ? `results-template-${typeSlug}.xlsx` : `results-${typeSlug}.xlsx`);
    });
  }

  function importFile(file: File) {
    startTransition(async () => {
      try {
        const { readXlsx } = await import("@/lib/spreadsheet");
        const data = await readXlsx(file);
        const result = await importResultsAction(data);
        if (result.error) {
          toast.error(result.error);
          return;
        }
        const { saved, failures } = result.value!;
        toast.success(t("results.imported", { count: saved }), {
          description: failures.length
            ? failures.slice(0, 5).map((f) => t("results.importRow", { row: f.row, message: f.message })).join("\n")
            : undefined,
        });
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
      } finally {
        if (fileRef.current) fileRef.current.value = "";
      }
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("results.title")}
        description={t("results.description")}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/results/analytes">{canDefine ? t("results.manageAnalytes") : t("results.analytes")}</Link>
            </Button>
            <Button variant="outline" size="sm" disabled={pending || !typeSlug || analytes.length === 0} onClick={() => download(true)}>
              <Download className="size-4" />
              {t("results.downloadTemplate")}
            </Button>
            <Button variant="outline" size="sm" disabled={pending || !typeSlug || analytes.length === 0} onClick={() => download(false)}>
              <Download className="size-4" />
              {t("results.downloadResults")}
            </Button>
            {canWrite && (
              <>
                <Button size="sm" disabled={pending || analytes.length === 0} onClick={() => fileRef.current?.click()}>
                  <Upload className="size-4" />
                  {t("results.importExcel")}
                </Button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])}
                />
              </>
            )}
          </div>
        }
      >
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            go({ q: search });
          }}
        >
          <select
            aria-label={t("results.recordType")}
            value={typeSlug}
            onChange={(e) => go({ type: e.target.value, q: "" })}
            className="h-9 rounded-md border bg-background px-2 text-sm"
          >
            {types.map((ty) => (
              <option key={ty.slug} value={ty.slug}>
                {ty.name}
              </option>
            ))}
          </select>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("results.searchRecords")}
            className="h-9 max-w-xs"
          />
          <Button type="submit" size="sm" variant="secondary">
            {t("common.search")}
          </Button>
          <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <input type="checkbox" checked={showAll} onChange={(e) => go({ all: e.target.checked ? "1" : "" })} />
            {t("results.showAll")}
          </label>
        </form>
      </PageHeader>

      {analytes.length === 0 ? (
        <div className="rounded-lg border bg-card">
          <EmptyState
            art="tubes"
            title={t("results.noAnalytes")}
            action={
              <Button asChild size="sm">
                <Link href="/results/analytes">{t("results.setUpAnalytes")}</Link>
              </Button>
            }
          />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-[var(--shadow-soft)]">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-xs">
              <tr>
                <th className="sticky start-0 bg-muted px-3 py-2 text-start font-medium">{t("results.record")}</th>
                {columns.map((a) => (
                  <th key={a.id} className="whitespace-nowrap px-3 py-2 text-end font-medium" title={rangeText(a)}>
                    {a.code || a.name}
                    {a.unit && <span className="block font-normal text-muted-foreground" dir="ltr">{a.unit}</span>}
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-muted/30">
                  <td className="sticky start-0 bg-card px-3 py-1.5">
                    <span className="font-mono text-xs text-muted-foreground">{r.displayId}</span>{" "}
                    <span>{r.name}</span>
                  </td>
                  {columns.map((a) => {
                    const v = r.values[a.id] ?? "";
                    return (
                      <td key={a.id} className="whitespace-nowrap px-3 py-1.5 text-end tabular-nums" dir="ltr">
                        {v}
                        <FlagMark flag={flagResult(v, a.refLow, a.refHigh)} />
                      </td>
                    );
                  })}
                  <td className="px-2 py-1 text-end">
                    {canWrite && (
                      <Button size="sm" variant="ghost" onClick={() => setEditing(r)} aria-label={t("results.edit")}>
                        <Pencil className="size-4" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={columns.length + 2} className="py-10 text-center text-muted-foreground">
                    {showAll || query ? t("results.noRecords") : t("results.noneYet")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {total > rows.length && (
            <p className="border-t px-3 py-2 text-xs text-muted-foreground">
              {t("results.truncated", { shown: rows.length, total })}
            </p>
          )}
        </div>
      )}

      {editing && (
        <ResultsDialog
          key={editing.id}
          open
          onOpenChange={(o) => !o && setEditing(null)}
          entity={editing}
          analytes={analytes}
          values={editing.values}
        />
      )}
    </div>
  );
}
