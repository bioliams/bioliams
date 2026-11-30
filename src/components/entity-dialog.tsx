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
import { statusLabel } from "@/i18n/labels";
import { LocationPicker } from "@/components/location-picker";
import { Checkbox } from "@/components/ui/checkbox";

const NO_LOCATION = "__none__";
const DETAILS_KEY = "biolims:register-details";

interface EntityDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: { name: string; slug: string; fields: FieldDef[]; isInventory: boolean };
  locations: {
    id: string;
    name: string;
    kind: string;
    parentId: string | null;
    mirrorOfId: string | null;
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
  // Into a freezer with a backup: halve it, the other half to the same well there.
  const [withBackup, setWithBackup] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  // Optional fields wait behind "More details" on phones. On a desktop there's
  // room for everything, so it starts open; whatever the person last chose sticks.
  // (The dialog only mounts after a click, so reading the browser here is safe.)
  const [detailsOpen, setDetailsOpenState] = useState(() => {
    if (editing) return true;
    const saved = window.localStorage.getItem(DETAILS_KEY);
    if (saved !== null) return saved === "open";
    return window.matchMedia("(min-width: 1024px)").matches;
  });
  const setDetailsOpen = (next: boolean | ((open: boolean) => boolean)) =>
    setDetailsOpenState((open) => {
      const value = typeof next === "function" ? next(open) : next;
      window.localStorage.setItem(DETAILS_KEY, value ? "open" : "closed");
      return value;
    });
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

  const twin = !editing && locationId !== NO_LOCATION ? locations.find((l) => l.mirrorOfId === locationId) : undefined;
  const backupFreezer = (() => {
    for (let at = twin; at; at = locations.find((l) => l.id === at!.parentId)) {
      if (at.kind === "freezer") return at;
    }
    return twin;
  })();
  const backingUp = Boolean(twin) && withBackup;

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
          { backup: backingUp },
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
      // With a backup, the next well must be free in both boxes.
      const [occupancy, twinOccupancy] = await Promise.all([
        getOccupancyAction(locationId),
        backingUp && twin ? getOccupancyAction(twin.id) : Promise.resolve({ value: [] }),
      ]);
      const taken = [...(occupancy.value ?? []), ...(twinOccupancy.value ?? []), ...(justPlaced ? [justPlaced] : [])];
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
      <DialogContent className="overflow-y-auto sm:max-h-[90vh] sm:max-w-2xl lg:max-w-3xl max-sm:inset-0 max-sm:flex max-sm:h-dvh max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:flex-col max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>
            {editing
              ? t("record.dialog.editTitle", { name: entity!.name })
              : t("record.dialog.registerTitle", { type: type.name })}
          </DialogTitle>
          <DialogDescription>{t("record.dialog.requiredHint")}</DialogDescription>
        </DialogHeader>

        <form
          onSubmit={onSubmit}
          onKeyDown={(e) => {
            // Ctrl+Enter (⌘+Enter on a Mac): save and start the next one.
            if (!editing && e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              keepGoing.current = true;
              e.currentTarget.requestSubmit();
            }
          }}
          className="flex flex-1 flex-col gap-6"
        >
          <Section title={t("record.dialog.sectionWhat")} columns>
            <div className={cn("space-y-2", requiredFields.length === 0 && "sm:col-span-2")}>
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
              <LocationPicker
                id="entity-location"
                locations={locations}
                value={locationId === NO_LOCATION ? null : locationId}
                onChange={(value) => {
                  setLocationId(value ?? NO_LOCATION);
                  setPosition(null);
                }}
                noneLabel={t("record.dialog.unassigned")}
              />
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
                  alsoLocationId={backingUp ? twin?.id : undefined}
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

            {twin && (
              <label className="flex items-start gap-2 rounded-lg border border-dashed p-2.5 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={withBackup}
                  onCheckedChange={(v) => setWithBackup(v === true)}
                />
                <span>
                  <span className="font-medium">{t("record.backup.label")}</span>
                  <span className="block text-xs text-muted-foreground">
                    {t("record.backup.help", { freezer: backupFreezer?.name ?? twin.name })}
                  </span>
                </span>
              </label>
            )}
          </Section>

          {stockExtras && (
            <Section title={t("record.dialog.sectionStock")}>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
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
                <div className="col-span-2 space-y-2 sm:col-span-1">
                  <Label htmlFor="entity-expires">{t("record.dialog.expiryDate")}</Label>
                  <DateInput id="entity-expires" value={expiresAt} onChange={setExpiresAt} />
                  {errors.expiresAt && <p className="text-xs text-red-600">{errors.expiresAt}</p>}
                </div>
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
              <div className="grid gap-4 border-t px-4 py-4 sm:grid-cols-2">
                {optionalFields.map(fieldInput)}
                {statusField}
                {stockExtras && (
                  <div className="grid grid-cols-2 gap-4 sm:col-span-2 sm:grid-cols-3">
                    <div className="col-span-2 space-y-2 sm:col-span-1">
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
                  <div className="sm:col-span-2">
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
                  </div>
                )}
              </div>
            )}
          </section>

          <DialogFooter className="-bottom-4 mt-auto flex-row flex-wrap items-center justify-end">
            {!editing && (
              <span className="me-auto hidden text-xs text-muted-foreground lg:inline">
                {t("record.dialog.nextShortcut")}
              </span>
            )}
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
function Section({
  title,
  columns = false,
  children,
}: {
  title: string;
  /** Lay the fields out two to a row from tablet width up. */
  columns?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4">
      <h3 className="text-sm font-semibold text-foreground/80">{title}</h3>
      <div className={cn("grid gap-4", columns && "sm:grid-cols-2")}>{children}</div>
    </section>
  );
}
