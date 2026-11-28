"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateInput } from "@/components/date-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useOfflineAction } from "@/lib/offline-actions";
import { flagResult } from "@/lib/result-flag";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";

export interface AnalyteOption {
  id: string;
  name: string;
  code: string | null;
  unit: string | null;
  category: string | null;
  refLow: string | null;
  refHigh: string | null;
}

/** "70–100", "< 200", "> 40", or nothing. */
export function rangeText(a: Pick<AnalyteOption, "refLow" | "refHigh">) {
  const n = (x: string) => String(Number(x));
  if (a.refLow !== null && a.refHigh !== null) return `${n(a.refLow)}–${n(a.refHigh)}`;
  if (a.refHigh !== null) return `< ${n(a.refHigh)}`;
  if (a.refLow !== null) return `> ${n(a.refLow)}`;
  return "";
}

export function FlagMark({ flag }: { flag: "low" | "high" | null }) {
  const t = useT();
  if (!flag) return null;
  return (
    <span
      title={t(`results.flag.${flag}`)}
      className="ms-1 text-xs font-semibold text-red-600 dark:text-red-400"
    >
      {flag === "high" ? "H" : "L"}
    </span>
  );
}

/**
 * Enter or correct every result for one record, analyte by analyte, grouped
 * by panel. Blank a value to remove it.
 */
export function ResultsDialog({
  open,
  onOpenChange,
  entity,
  analytes,
  values,
  revalidate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entity: { id: string; displayId: string; name: string };
  analytes: AnalyteOption[];
  /** Current values by analyte id. */
  values: Record<string, string>;
  /** Page to refresh besides the results sheet. */
  revalidate?: string;
}) {
  const router = useRouter();
  const t = useT();
  const runAction = useOfflineAction();
  const [draft, setDraft] = useState<Record<string, string>>(values);
  const [measuredAt, setMeasuredAt] = useState("");
  const [filter, setFilter] = useState("");
  const [pending, startTransition] = useTransition();

  const q = filter.trim().toLowerCase();
  const shown = q
    ? analytes.filter((a) => `${a.name} ${a.code ?? ""} ${a.category ?? ""}`.toLowerCase().includes(q))
    : analytes;
  const groups = new Map<string, AnalyteOption[]>();
  for (const a of shown) {
    const key = a.category || t("results.uncategorised");
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const entries = analytes
      .filter((a) => (draft[a.id] ?? "") !== (values[a.id] ?? "") || (measuredAt && draft[a.id]))
      .map((a) => ({ analyteId: a.id, value: draft[a.id] ?? "", measuredAt: measuredAt || null }));
    startTransition(async () => {
      const result = await runAction<number>(
        "saveResults",
        [entity.id, entries, revalidate],
        t("offline.labels.results", { what: `${entity.displayId} ${entity.name}` })
      );
      if (result.error) {
        toast.error(result.error);
        return;
      }
      if (result.queued) {
        onOpenChange(false);
        return;
      }
      toast.success(t("results.saved", { count: result.value ?? 0 }));
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("results.enterFor", { name: entity.name })}</DialogTitle>
          <DialogDescription>
            <span className="font-mono">{entity.displayId}</span> · {t("results.dialogHelp")}
          </DialogDescription>
        </DialogHeader>
        {analytes.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{t("results.noAnalytes")}</p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="results-date">{t("results.measuredAt")}</Label>
                <DateInput id="results-date" value={measuredAt} onChange={setMeasuredAt} className="w-44" />
              </div>
              <Input
                aria-label={t("results.filterAnalytes")}
                placeholder={t("results.filterAnalytes")}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="h-9 max-w-xs flex-1"
              />
            </div>
            {[...groups.entries()].map(([category, list]) => (
              <fieldset key={category} className="space-y-1">
                <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {category}
                </legend>
                <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                  {list.map((a) => {
                    const v = draft[a.id] ?? "";
                    const flag = flagResult(v, a.refLow, a.refHigh);
                    return (
                      <label key={a.id} className="flex items-center gap-2 text-sm">
                        <span className="min-w-0 flex-1 truncate" title={a.name}>
                          {a.name}
                          {a.code && <span className="ms-1 text-xs text-muted-foreground">{a.code}</span>}
                        </span>
                        <Input
                          value={v}
                          onChange={(e) => setDraft((d) => ({ ...d, [a.id]: e.target.value }))}
                          className={cn("h-8 w-24", flag && "border-red-500 text-red-700 dark:text-red-300")}
                          dir="ltr"
                        />
                        <span className="w-28 text-xs text-muted-foreground" dir="ltr">
                          {a.unit}
                          {rangeText(a) && <span className="block opacity-70">{rangeText(a)}</span>}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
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
  );
}
