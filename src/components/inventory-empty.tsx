"use client";

import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";

export interface StockType {
  name: string;
  slug: string;
}

/**
 * What the inventory says when it's empty. If some record type already tracks
 * stock, the lab only lacks records — so say that and offer to register one,
 * rather than sending people to a setting that's already on.
 */
export function InventoryEmpty({
  types,
  canWrite,
  compact,
}: {
  types: StockType[];
  canWrite: boolean;
  compact?: boolean;
}) {
  const t = useT();
  if (types.length === 0) return <EmptyState compact={compact} art="flask" title={t("inventory.empty")} />;

  const names = new Intl.ListFormat(t.locale, { type: "disjunction" }).format(types.map((ty) => ty.name));
  return (
    <EmptyState
      compact={compact}
      art="flask"
      title={t("inventory.emptyNoItems")}
      hint={t("inventory.emptyNoItemsHint", { types: names })}
      action={
        canWrite && (
          <div className="flex flex-wrap justify-center gap-2">
            {types.slice(0, 3).map((ty, i) => (
              <Button key={ty.slug} variant={i === 0 ? "default" : "outline"} size="sm" asChild>
                <Link href={`/t/${ty.slug}?new=1`}>{t("registry.register", { type: ty.name })}</Link>
              </Button>
            ))}
          </div>
        )
      }
    />
  );
}
