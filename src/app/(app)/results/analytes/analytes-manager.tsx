"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { rangeText } from "@/components/results-dialog";
import { addDefaultAnalytesAction, archiveAnalyteAction, saveAnalyteAction } from "../actions";
import { useT } from "@/i18n/client";

interface Row {
  id: string;
  name: string;
  code: string | null;
  unit: string | null;
  category: string | null;
  refLow: string | null;
  refHigh: string | null;
  sortOrder: number;
  archived: boolean;
}

type Draft = Omit<Row, "id" | "archived" | "sortOrder"> & { sortOrder: string };

const EMPTY: Draft = { name: "", code: "", unit: "", category: "", refLow: "", refHigh: "", sortOrder: "" };

export function AnalytesManager({ analytes, canDefine }: { analytes: Row[]; canDefine: boolean }) {
  const t = useT();
  const router = useRouter();
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const active = analytes.filter((a) => !a.archived);
  const archived = analytes.filter((a) => a.archived);

  function run(fn: () => Promise<{ error?: string; fieldErrors?: Record<string, string> }>, ok: string) {
    startTransition(async () => {
      const result = await fn();
      if (result.error) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(ok);
      setEditing(null);
      setErrors({});
      router.refresh();
    });
  }

  function open(row: Row | null) {
    setErrors({});
    setEditing({
      id: row?.id ?? null,
      draft: row
        ? {
            name: row.name,
            code: row.code ?? "",
            unit: row.unit ?? "",
            category: row.category ?? "",
            refLow: row.refLow ? String(Number(row.refLow)) : "",
            refHigh: row.refHigh ? String(Number(row.refHigh)) : "",
            sortOrder: String(row.sortOrder),
          }
        : EMPTY,
    });
  }

  const table = (rows: Row[], isArchived: boolean) => (
    <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-[var(--shadow-soft)]">
      <table className="w-full text-sm">
        <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 text-start font-medium">{t("results.fields.category")}</th>
            <th className="px-3 py-2 text-start font-medium">{t("results.fields.name")}</th>
            <th className="px-3 py-2 text-start font-medium">{t("results.fields.code")}</th>
            <th className="px-3 py-2 text-start font-medium">{t("results.fields.unit")}</th>
            <th className="px-3 py-2 text-start font-medium">{t("results.fields.range")}</th>
            <th />
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((a) => (
            <tr key={a.id} className={isArchived ? "text-muted-foreground" : undefined}>
              <td className="px-3 py-1.5 text-muted-foreground">{a.category}</td>
              <td className="px-3 py-1.5 font-medium">{a.name}</td>
              <td className="px-3 py-1.5 font-mono text-xs">{a.code}</td>
              <td className="px-3 py-1.5" dir="ltr">{a.unit}</td>
              <td className="px-3 py-1.5 tabular-nums" dir="ltr">{rangeText(a)}</td>
              <td className="px-2 py-1 text-end whitespace-nowrap">
                {canDefine && (
                  <>
                    {!isArchived && (
                      <Button size="sm" variant="ghost" onClick={() => open(a)}>
                        {t("common.edit")}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() =>
                        run(
                          () => archiveAnalyteAction(a.id, !isArchived),
                          isArchived ? t("results.restored") : t("results.archived")
                        )
                      }
                    >
                      {isArchived ? t("results.restore") : t("results.archive")}
                    </Button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("results.analytes")}
        description={t("results.analytesDesc")}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/results">{t("results.backToResults")}</Link>
            </Button>
            {canDefine && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const result = await addDefaultAnalytesAction();
                      if (result.error) toast.error(result.error);
                      else toast.success(t("results.defaultsAdded", { count: result.value ?? 0 }));
                      router.refresh();
                    })
                  }
                >
                  {t("results.addDefaults")}
                </Button>
                <Button size="sm" onClick={() => open(null)}>
                  {t("results.newAnalyte")}
                </Button>
              </>
            )}
          </div>
        }
      />

      {active.length === 0 ? (
        <div className="rounded-md border bg-card p-10 text-center text-sm text-muted-foreground">
          {t("results.noAnalytesYet")}
        </div>
      ) : (
        table(active, false)
      )}

      {archived.length > 0 && (
        <section className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            {t("results.archivedList")} <Badge variant="outline">{archived.length}</Badge>
          </h2>
          {table(archived, true)}
        </section>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing?.id ? t("results.editAnalyte") : t("results.newAnalyte")}</DialogTitle>
            <DialogDescription>{t("results.analyteHelp")}</DialogDescription>
          </DialogHeader>
          {editing && (
            <form
              className="grid grid-cols-2 gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                const d = editing.draft;
                run(
                  () =>
                    saveAnalyteAction(editing.id, {
                      ...d,
                      sortOrder: d.sortOrder.trim() ? Number(d.sortOrder) : null,
                    }),
                  t("results.analyteSaved")
                );
              }}
            >
              {(
                [
                  ["name", 2],
                  ["code", 1],
                  ["unit", 1],
                  ["category", 2],
                  ["refLow", 1],
                  ["refHigh", 1],
                  ["sortOrder", 1],
                ] as const
              ).map(([key, span]) => (
                <div key={key} className={span === 2 ? "col-span-2 space-y-1.5" : "space-y-1.5"}>
                  <Label htmlFor={`analyte-${key}`}>
                    {t(`results.fields.${key}`)}
                    {key === "name" && <span className="ms-0.5 text-red-600">*</span>}
                  </Label>
                  <Input
                    id={`analyte-${key}`}
                    value={editing.draft[key] ?? ""}
                    required={key === "name"}
                    type={key === "refLow" || key === "refHigh" || key === "sortOrder" ? "number" : "text"}
                    step="any"
                    dir={key === "unit" || key === "code" ? "ltr" : undefined}
                    onChange={(e) =>
                      setEditing((cur) => cur && { ...cur, draft: { ...cur.draft, [key]: e.target.value } })
                    }
                  />
                  {errors[key] && <p className="text-xs text-red-600">{errors[key]}</p>}
                </div>
              ))}
              <DialogFooter className="col-span-2">
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" disabled={pending}>
                  {pending ? t("common.saving") : t("common.save")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
