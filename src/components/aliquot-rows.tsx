"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PositionPicker, type Position } from "@/components/position-picker";
import { wellLabel } from "@/lib/well";
import { useT } from "@/i18n/client";
import { kindLabel } from "@/i18n/labels";

export interface AliquotDraft {
  key: number;
  locationId: string;
  position: Position;
  quantity: string;
}

interface Loc {
  id: string;
  name: string;
  kind: string;
  gridRows: number | null;
  gridCols: number | null;
}

let nextKey = 1;

/**
 * The aliquots registered with a record, one row per tube: where it goes
 * (down to the well) and, for stock-tracked types, how much is in it.
 */
export function AliquotRows({
  value,
  onChange,
  locations,
  tracksStock,
  unit,
  parentPlace,
  error,
}: {
  value: AliquotDraft[];
  onChange: (next: AliquotDraft[]) => void;
  locations: Loc[];
  tracksStock: boolean;
  unit: string;
  /** The parent's own well, so no aliquot is put on top of it. */
  parentPlace: { locationId: string | null; position: Position };
  error?: string;
}) {
  const t = useT();
  const [count, setCount] = useState("1");
  const [where, setWhere] = useState("");
  const [each, setEach] = useState("");
  const [picking, setPicking] = useState<number | null>(null);

  function addMany() {
    const n = Math.min(Math.max(Math.floor(Number(count) || 0), 0), 96 - value.length);
    if (n <= 0) return;
    onChange([
      ...value,
      ...Array.from({ length: n }, () => ({ key: nextKey++, locationId: where, position: null, quantity: each })),
    ]);
  }

  function update(key: number, patch: Partial<AliquotDraft>) {
    onChange(value.map((a) => (a.key === key ? { ...a, ...patch } : a)));
  }

  /** Wells taken by the parent and the other aliquots in the same box. */
  function reservedFor(row: AliquotDraft) {
    const out: { row: number; col: number; label: string }[] = [];
    if (parentPlace.position && parentPlace.locationId === row.locationId) {
      out.push({ ...parentPlace.position, label: t("record.aliquots.parent") });
    }
    value.forEach((a, i) => {
      if (a.key !== row.key && a.position && a.locationId === row.locationId) {
        out.push({ ...a.position, label: t("record.aliquots.number", { n: i + 1 }) });
      }
    });
    return out;
  }

  return (
    <fieldset className="space-y-3 rounded-md border p-3">
      <legend className="px-1 text-sm font-medium">{t("record.aliquots.title")}</legend>
      <p className="text-xs text-muted-foreground">{t("record.aliquots.help")}</p>

      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor="aliquot-count" className="text-xs">{t("record.aliquots.count")}</Label>
          <Input
            id="aliquot-count"
            type="number"
            min="1"
            max="96"
            className="h-8 w-20"
            value={count}
            onChange={(e) => setCount(e.target.value)}
          />
        </div>
        <div className="min-w-40 flex-1 space-y-1">
          <Label htmlFor="aliquot-where" className="text-xs">{t("common.location")}</Label>
          <LocationSelect id="aliquot-where" value={where} onChange={setWhere} locations={locations} />
        </div>
        {tracksStock && (
          <div className="space-y-1">
            <Label htmlFor="aliquot-each" className="text-xs">{t("record.aliquots.each", { unit })}</Label>
            <Input
              id="aliquot-each"
              type="number"
              step="any"
              min="0"
              className="h-8 w-24"
              value={each}
              onChange={(e) => setEach(e.target.value)}
            />
          </div>
        )}
        <Button type="button" size="sm" variant="outline" onClick={addMany} disabled={value.length >= 96}>
          <Plus className="size-4" />
          {t("record.aliquots.add")}
        </Button>
      </div>

      {value.length > 0 && (
        <ol className="space-y-2">
          {value.map((a, i) => {
            const loc = locations.find((l) => l.id === a.locationId);
            const grid = loc?.gridRows && loc.gridCols ? { rows: loc.gridRows, cols: loc.gridCols } : null;
            return (
              <li key={a.key} className="space-y-2 rounded-md bg-muted/30 p-2">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="w-6 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                  <LocationSelect
                    value={a.locationId}
                    onChange={(id) => update(a.key, { locationId: id, position: null })}
                    locations={locations}
                    label={t("record.aliquots.locationOf", { n: i + 1 })}
                    className="min-w-36 flex-1"
                  />
                  {grid && (
                    <Button
                      type="button"
                      size="sm"
                      variant={picking === a.key ? "secondary" : "outline"}
                      className="h-8"
                      onClick={() => setPicking(picking === a.key ? null : a.key)}
                    >
                      {a.position ? wellLabel(a.position.row, a.position.col) : t("record.aliquots.pickWell")}
                    </Button>
                  )}
                  {tracksStock && (
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      aria-label={t("record.aliquots.amountOf", { n: i + 1 })}
                      placeholder={unit}
                      className="h-8 w-24"
                      value={a.quantity}
                      onChange={(e) => update(a.key, { quantity: e.target.value })}
                    />
                  )}
                  <button
                    type="button"
                    aria-label={t("record.aliquots.remove", { n: i + 1 })}
                    className="rounded-full p-1 hover:bg-muted"
                    onClick={() => onChange(value.filter((x) => x.key !== a.key))}
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                {grid && picking === a.key && (
                  <PositionPicker
                    locationId={a.locationId}
                    rows={grid.rows}
                    cols={grid.cols}
                    value={a.position}
                    reserved={reservedFor(a)}
                    onChange={(position) => {
                      update(a.key, { position });
                      if (position) setPicking(null);
                    }}
                  />
                )}
              </li>
            );
          })}
        </ol>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </fieldset>
  );
}

function LocationSelect({
  id,
  value,
  onChange,
  locations,
  label,
  className,
}: {
  id?: string;
  value: string;
  onChange: (id: string) => void;
  locations: Loc[];
  label?: string;
  className?: string;
}) {
  const t = useT();
  return (
    <select
      id={id}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`h-8 w-full rounded-md border bg-background px-2 text-sm ${className ?? ""}`}
    >
      <option value="">{t("record.dialog.unassigned")}</option>
      {locations.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name} ({kindLabel(t, l.kind)}
          {l.gridRows && l.gridCols ? ` · ${l.gridRows}×${l.gridCols}` : ""})
        </option>
      ))}
    </select>
  );
}
