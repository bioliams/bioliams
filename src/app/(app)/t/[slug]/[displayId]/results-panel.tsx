"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FlagMark, rangeText, ResultsDialog, type AnalyteOption } from "@/components/results-dialog";
import { flagResult } from "@/lib/result-flag";
import { useT } from "@/i18n/client";

/** A record's test results, and the way in to entering them. */
export function ResultsPanel({
  entity,
  analytes,
  results,
  canWrite,
  path,
}: {
  entity: { id: string; displayId: string; name: string };
  analytes: AnalyteOption[];
  results: { analyteId: string; name: string; value: string; unit: string | null; measuredAt: string | null; refLow: string | null; refHigh: string | null }[];
  canWrite: boolean;
  path: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">{t("results.panelTitle")}</CardTitle>
        {canWrite && analytes.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
            {results.length ? t("results.edit") : t("results.enter")}
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {results.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {analytes.length === 0 ? (
              <Link href="/results/analytes" className="hover:underline">
                {t("results.setUpAnalytes")}
              </Link>
            ) : (
              t("results.noneForRecord")
            )}
          </p>
        ) : (
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {results.map((r) => (
                <tr key={r.analyteId}>
                  <td className="py-1 pe-2">{r.name}</td>
                  <td className="py-1 text-end tabular-nums font-medium" dir="ltr">
                    {r.value}
                    <FlagMark flag={flagResult(r.value, r.refLow, r.refHigh)} />
                  </td>
                  <td className="py-1 ps-2 text-xs text-muted-foreground" dir="ltr">
                    {r.unit} {rangeText(r) && <span className="opacity-70">({rangeText(r)})</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
      {open && (
        <ResultsDialog
          open
          onOpenChange={setOpen}
          entity={entity}
          analytes={analytes}
          values={Object.fromEntries(results.map((r) => [r.analyteId, r.value]))}
          revalidate={path}
        />
      )}
    </Card>
  );
}
