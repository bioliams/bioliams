"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/date-input";
import { updateInventoryAction } from "./actions";
import { useT } from "@/i18n/client";

type Field = "quantity" | "minThreshold" | "zeroPoint" | "expiresAt";

/**
 * One inline-editable stock setting; commits on blur or Enter. Blank clears
 * the minimum and expiry, and resets the zero point to 0.
 */
export function StockCell({
  entityId,
  field,
  value: initial,
  unit,
  placeholder,
  disabled,
}: {
  entityId: string;
  field: Field;
  value: string;
  unit?: string;
  placeholder?: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const t = useT();
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);

  // Takes the value to save, as a date picked from the calendar arrives in the
  // same moment as its state update.
  async function commit(next = value) {
    if (next === initial) return;
    if (field === "quantity" && !next.trim()) {
      setValue(initial);
      return;
    }
    setSaving(true);
    const result = await updateInventoryAction(entityId, { [field]: next });
    setSaving(false);
    if (result.error) {
      toast.error(result.error);
      setValue(initial);
      return;
    }
    toast.success(t(`inventory.saved.${field}`));
    router.refresh();
  }

  if (field === "expiresAt") {
    // The reader's calendar, as everywhere else: Solar Hijri in Persian.
    return (
      <DateInput
        value={value}
        onChange={setValue}
        onCommit={(iso) => void commit(iso)}
        disabled={saving || disabled}
        aria-label={t(`inventory.fieldLabel.${field}`)}
        className="w-40"
      />
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <Input
        type="number"
        step="any"
        min="0"
        value={value}
        placeholder={placeholder}
        disabled={saving || disabled}
        aria-label={t(`inventory.fieldLabel.${field}`)}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="h-8 w-24"
      />
      {unit && <span className="text-xs text-muted-foreground">{unit}</span>}
    </div>
  );
}
