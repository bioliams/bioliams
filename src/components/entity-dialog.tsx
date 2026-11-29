"use client";

import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { FieldDef } from "@/db/schema/lims";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/date-input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EntityFieldInput } from "@/components/entity-field-input";
import { PositionPicker, type Position } from "@/components/position-picker";
import { AliquotRows, type AliquotDraft } from "@/components/aliquot-rows";
import { useOfflineAction } from "@/lib/offline-actions";
import { useT } from "@/i18n/client";
import { getOccupancyAction } from "@/app/(app)/locations/actions";
import { nextFreeWell } from "@/lib/well";
import { nextName } from "@/lib/next-name";
import { cn } from "@/lib/utils";
import { kindLabel, statusLabel } from "@/i18n/labels";

const NO_LOCATION = "__none__";

interface EntityDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: { name: string; slug: string; fields: FieldDef[]; isInventory: boolean };
  locations: {
    id: string;
    name: string;
    kind: string;
    gridRows: number | null;
    gridCols: number | null;
  }[];
  /** Provide to edit an existing record instead of creating one. */
  entity?: {
    id: string;
    name: string;
    status: string;
    data: Record<string, unknown>;
    locationId: string | null;
    positionRow: number | null;
    positionCol: number | null;
  };
}

export function EntityDialog({ open, onOpenChange, type, locations, entity }: EntityDialogProps) {
  const router = useRouter();
  const t = useT();
  const runAction = useOfflineAction();
  const editing = Boolean(entity);
  const [name, setName] = useState(entity?.name ?? "");
  const [status, setStatus] = useState(entity?.status ?? "active");
  const [locationId, setLocationId] = useState(entity?.locationId ?? NO_LOCATION);
  const [position, setPosition] = useState<Position>(
    entity?.positionRow != null && entity?.positionCol != null
      ? { row: entity.positionRow, col: entity.positionCol }
      : null
  );
  const [data, setData] = useState<Record<string, unknown>>(entity?.data ?? {});
  const [quantity, setQuantity] = useState("0");
  // The unit people would write themselves: "units" reads oddly in Persian.
  const [unit, setUnit] = useState(t.locale === "fa" ? "عدد" : "units");
  const [expiresAt, setExpiresAt] = useState("");
  const [minThreshold, setMinThreshold] = useState("");
  const [zeroPoint, setZeroPoint] = useState("0");
  const [lot, setLot] = useState("");
  const [aliquots, setAliquots] = useState<AliquotDraft[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  // Optional fields wait behind "More details"; editing shows everything.
  const [detailsOpen, setDetailsOpen] = useState(editing);
  // Bumped after saving so the box grid re-reads which wells are taken.
  const [occupancyKey, setOccupancyKey] = useState(0);
  const keepGoing = useRef(false);
  const nameInput = useRef<HTMLInputElement>(null);

  const requiredFields = type.fields.filter((f) => f.required);
  const optionalFields = type.fields.filter((f) => !f.required);
  const stockExtras = type.isInventory && !editing;
  const optionalCount = optionalFields.length + 1 + (stockExtras ? 3 : 0) + (editing ? 0 : 1);
  // Keys that live in "More details": if one of them fails validation, open it.
  const detailKeys = new Set([
    ...optionalFields.map((f) => f.key),
    "status",
    "lot",
    "minThreshold",
    "zeroPoint",
    "aliquots",
  ]);

  const selectedLocation = locations.find((l) => l.id === locationId);
  const grid =
    selectedLocation?.gridRows && selectedLocation.gridCols
      ? { rows: selectedLocation.gridRows, cols: selectedLocation.gridCols }
      : null;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setErrors({});

    const resolvedLocation = locationId === NO_LOCATION ? null : locationId;
    const placed = grid && position ? position : null;
    const where = {
      locationId: resolvedLocation,
      positionRow: placed?.row ?? null,
      positionCol: placed?.col ?? null,
    };
    const result = editing
      ? await runAction<string>("updateEntity", [entity!.id, type.slug, {
          name,
          status,
          data,
          ...where,
        }], t("offline.labels.edit", { what: `${type.name}: ${name}` }))
      : await runAction<string>("createEntity", [
          {
            typeSlug: type.slug,
            name,
            status,
            data,
            ...where,
            ...(type.isInventory
              ? { quantity, unit, expiresAt, minThreshold, zeroPoint, lot: lot.trim() || null }
              : {}),
          },
          aliquots.map((a) => {
            const loc = locations.find((l) => l.id === a.locationId);
            const placed = loc?.gridRows && loc.gridCols && a.position ? a.position : null;
            return {
              locationId: a.locationId || null,
              positionRow: placed?.row ?? null,
              positionCol: placed?.col ?? null,
              quantity: type.isInventory ? a.quantity : null,
            };
          }),
        ], t("offline.labels.register", { what: `${type.name}: ${name}` }));

    setPending(false);
    if (result.error) {
      const fieldErrors = result.fieldErrors ?? {};
      setErrors(fieldErrors);
      if (Object.keys(fieldErrors).some((k) => detailKeys.has(k))) setDetailsOpen(true);
      toast.error(result.error);
      return;
    }
    if (!editing && keepGoing.current) {
      await readyForNext(result.queued ? null : result.value ?? "");
      return;
    }
    if (result.queued) {
      // Saved on the device; it gets its ID when it reaches the server.
      onOpenChange(false);
      if (!editing) {
        setName("");
        setData({});
        setPosition(null);
        setAliquots([]);
      }
      return;
    }
    toast.success(
      editing ? t("record.dialog.updated") : t("record.dialog.registered", { id: result.value ?? "" }),
      !editing && aliquots.length
        ? { description: t("record.aliquots.registered", { count: aliquots.length }) }
        : undefined
    );
    onOpenChange(false);
    if (!editing) {
      setName("");
      setData({});
      // Keep the box — the next sample usually goes next to this one.
      setPosition(null);
      setAliquots([]);
    }
    router.refresh();
  }

  /** After "Save and add another": same type, place and details; next name, next free well. */
  async function readyForNext(id: string | null) {
    if (id !== null) toast.success(t("record.dialog.savedNext", { id }));
    const justPlaced = grid && position ? position : null;
    setName((n) => nextName(n));
    setAliquots([]);
    if (grid && locationId !== NO_LOCATION) {
      const occupancy = await getOccupancyAction(locationId);
      const taken = [...(occupancy.value ?? []), ...(justPlaced ? [justPlaced] : [])];
      setPosition(nextFreeWell(grid.rows, grid.cols, taken, justPlaced));
      setOccupancyKey((k) => k + 1);
    } else {
      setPosition(null);
    }
    router.refresh();
    nameInput.current?.focus();
    nameInput.current?.select();
  }

  const statusField = (
    <div className="space-y-2">
      <Label htmlFor="entity-status">{t("common.status")}</Label>
      <Select value={status} onValueChange={setStatus}>
        <SelectTrigger id="entity-status" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {["active", "in-use", "depleted", "archived"].map((s) => (
            <SelectItem key={s} value={s}>
              {statusLabel(t, s)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  const fieldInput = (field: FieldDef) => (
    <EntityFieldInput
      key={field.key}
      field={field}
      value={data[field.key]}
      error={errors[field.key]}
      onChange={(value) => setData((prev) => ({ ...prev, [field.key]: value }))}
    />
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* A full screen on phones, so the form isn't a scrolling box inside a page. */}
      <DialogContent className="overflow-y-auto sm:max-h-[85vh] sm:max-w-lg max-sm:inset-0 max-sm:flex max-sm:h-dvh max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:flex-col max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>
            {editing
              ? t("record.dialog.editTitle", { name: entity!.name })
              : t("record.dialog.registerTitle", { type: type.name })}
          </DialogTitle>
          <DialogDescription>{t("record.dialog.requiredHint")}</DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="flex flex-1 flex-col gap-6">
          <Section title={t("record.dialog.sectionWhat")}>
            <div className="space-y-2">
              <Label htmlFor="entity-name">
                {t("common.name")}<span className="ms-0.5 text-red-600">*</span>
              </Label>
              <Input
                id="entity-name"
                ref={nameInput}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                autoFocus={!editing}
              />
              {errors.name && <p className="text-xs text-red-600">{errors.name}</p>}
            </div>
            {requiredFields.map(fieldInput)}
          </Section>

          <Section title={t("record.dialog.sectionWhere")}>
            <div className="space-y-2">
              <Label htmlFor="entity-location">{t("common.location")}</Label>
              <Select
                value={locationId}
                onValueChange={(value) => {
                  setLocationId(value);
                  setPosition(null);
                }}
              >
                <SelectTrigger id="entity-location" className="w-full">
                  <SelectValue placeholder={t("record.dialog.unassigned")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_LOCATION}>{t("record.dialog.unassigned")}</SelectItem>
                  {locations.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.name} ({kindLabel(t, l.kind)}
                      {l.gridRows && l.gridCols ? ` · ${l.gridRows}×${l.gridCols}` : ""})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {grid && (
              <div className="space-y-2">
                <Label>{t("record.dialog.positionIn", { name: selectedLocation!.name })}</Label>
                <PositionPicker
                  locationId={locationId}
                  rows={grid.rows}
                  cols={grid.cols}
                  value={position}
                  onChange={setPosition}
                  entityId={entity?.id}
                  refreshKey={occupancyKey}
                  reserved={aliquots.flatMap((a, i) =>
                    a.position && a.locationId === locationId
                      ? [{ ...a.position, label: t("record.aliquots.number", { n: i + 1 }) }]
                      : []
                  )}
                />
                {errors.position && <p className="text-xs text-red-600">{errors.position}</p>}
              </div>
            )}
          </Section>

          {stockExtras && (
            <Section title={t("record.dialog.sectionStock")}>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="entity-qty">{t("common.quantity")}</Label>
                  <Input
                    id="entity-qty"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="entity-unit">{t("common.unit")}</Label>
                  <Input id="entity-unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="entity-expires">{t("record.dialog.expiryDate")}</Label>
                <DateInput id="entity-expires" value={expiresAt} onChange={setExpiresAt} />
                {errors.expiresAt && <p className="text-xs text-red-600">{errors.expiresAt}</p>}
              </div>
            </Section>
          )}

          <section className="rounded-lg border">
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start"
              aria-expanded={detailsOpen}
              onClick={() => setDetailsOpen((o) => !o)}
            >
              <span>
                <span className="block font-medium">{t("record.dialog.moreDetails")}</span>
                <span className="block text-xs text-muted-foreground">
                  {t("record.dialog.moreDetailsCount", { count: optionalCount })}
                </span>
              </span>
              <ChevronDown
                className={cn("size-4 shrink-0 text-muted-foreground transition-transform", detailsOpen && "rotate-180")}
              />
            </button>
            {detailsOpen && (
              <div className="space-y-4 border-t px-4 py-4">
                {optionalFields.map(fieldInput)}
                {statusField}
                {stockExtras && (
                  <div className="grid grid-cols-2 gap-4">
                    <div className="col-span-2 space-y-2">
                      <Label htmlFor="entity-lot">{t("common.lot")}</Label>
                      <Input id="entity-lot" value={lot} onChange={(e) => setLot(e.target.value)} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="entity-min">{t("record.dialog.lowAt")}</Label>
                      <Input
                        id="entity-min"
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        placeholder={t("record.dialog.noWarning")}
                        value={minThreshold}
                        onChange={(e) => setMinThreshold(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="entity-zero" title={t("record.dialog.zeroPointTitle")}>
                        {t("record.dialog.zeroPoint")}
                      </Label>
                      <Input
                        id="entity-zero"
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        value={zeroPoint}
                        onChange={(e) => setZeroPoint(e.target.value)}
                      />
                    </div>
                  </div>
                )}
                {!editing && (
                  <AliquotRows
                    value={aliquots}
                    onChange={setAliquots}
                    locations={locations}
                    tracksStock={type.isInventory}
                    unit={unit}
                    parentPlace={{
                      locationId: locationId === NO_LOCATION ? null : locationId,
                      position: grid ? position : null,
                    }}
                    error={errors.aliquots}
                  />
                )}
              </div>
            )}
          </section>

          <DialogFooter className="mt-auto flex-row flex-wrap justify-end">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            {!editing && (
              <Button
                type="submit"
                variant="outline"
                disabled={pending}
                onClick={() => (keepGoing.current = true)}
              >
                {t("record.dialog.saveAndNext")}
              </Button>
            )}
            <Button type="submit" disabled={pending} onClick={() => (keepGoing.current = false)}>
              {pending
                ? t("common.saving")
                : editing
                  ? t("record.dialog.saveChanges")
                  : t("record.dialog.register")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A titled group of fields: what it is, where it lives, how much there is. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h3 className="text-sm font-semibold text-foreground/80">{title}</h3>
      {children}
    </section>
  );
}
