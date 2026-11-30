"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { DialogLoading } from "@/components/dialog-loading";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { FieldDef } from "@/db/schema/lims";
import { Button } from "@/components/ui/button";
import { Pencil, Split, Trash2 } from "lucide-react";
import { deleteEntityAction } from "@/app/(app)/t/[slug]/actions";
import { useT } from "@/i18n/client";

// Edit and split forms load after the page, not with it (see the effect below).
const EntityDialog = dynamic(() => import("@/components/entity-dialog").then((m) => m.EntityDialog), { loading: DialogLoading });
const SplitDialog = dynamic(() => import("./split-dialog").then((m) => m.SplitDialog), { loading: DialogLoading });

export function EntityDetailActions({
  type,
  entity,
  locations,
  stock,
}: {
  type: { name: string; slug: string; fields: FieldDef[]; isInventory: boolean };
  entity: {
    id: string;
    name: string;
    status: string;
    data: Record<string, unknown>;
    locationId: string | null;
    positionRow: number | null;
    positionCol: number | null;
  };
  locations: {
    id: string;
    name: string;
    kind: string;
    parentId: string | null;
    mirrorOfId: string | null;
    gridRows: number | null;
    gridCols: number | null;
  }[];
  stock: { quantity: string; unit: string } | null;
}) {
  const router = useRouter();
  const t = useT();
  const [editOpen, setEditOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [editUsed, setEditUsed] = useState(false);
  const [splitUsed, setSplitUsed] = useState(false);

  // Fetched once the page is idle: ready on first click, and cached by the
  // service worker so editing still works offline.
  useEffect(() => {
    const load = () => {
      void import("@/components/entity-dialog");
      void import("./split-dialog");
    };
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(load, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(load, 2000);
    return () => clearTimeout(id);
  }, []);

  async function handleDelete() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    const result = await deleteEntityAction(entity.id, type.slug);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(t("record.actionsBar.archived"));
    router.push(`/t/${type.slug}`);
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        onClick={() => {
          setEditUsed(true);
          setEditOpen(true);
        }}
      >
        <Pencil className="size-4" />
        {t("common.edit")}
      </Button>
      <Button
        variant="outline"
        onClick={() => {
          setSplitUsed(true);
          setSplitOpen(true);
        }}
      >
        <Split className="size-4" />
        {t("record.actionsBar.split")}
      </Button>
      {/* Set apart, and quiet until asked twice: deleting is the one you regret. */}
      <Button
        variant={confirming ? "destructive" : "ghost"}
        className={confirming ? "ms-2" : "ms-2 text-muted-foreground hover:text-red-600"}
        onClick={handleDelete}
      >
        <Trash2 className="size-4" />
        {confirming ? t("record.actionsBar.confirmDelete") : t("common.delete")}
      </Button>
      {editUsed && (
        <EntityDialog
          key={`${entity.id}-${editOpen}`}
          open={editOpen}
          onOpenChange={setEditOpen}
          type={type}
          locations={locations}
          entity={entity}
        />
      )}
      {splitUsed && (
        <SplitDialog
          open={splitOpen}
          onOpenChange={setSplitOpen}
          entityId={entity.id}
          entityName={entity.name}
          slug={type.slug}
          unit={stock?.unit ?? null}
          available={stock?.quantity ?? null}
          locations={locations}
        />
      )}
    </div>
  );
}
