import type { FieldDef } from "@/db/schema/lims";
import type { T } from "@/i18n/translate";
import { intlTag } from "@/i18n/config";

/**
 * Human-readable rendering of a stored field value. Lives outside the client
 * component so server components can call it directly.
 */
export function formatFieldValue(field: FieldDef, value: unknown, t?: T): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field.type === "boolean") {
    if (t) return value ? t("common.yes") : t("common.no");
    return value ? "Yes" : "No";
  }
  if (field.type === "multiselect" && Array.isArray(value)) return value.join(", ");
  // Stored as ISO "YYYY-MM-DD"; shown in the reader's calendar like every other
  // date in the app (Solar Hijri in Persian). Read as UTC so the day can't shift.
  if (field.type === "date" && t && typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Intl.DateTimeFormat(intlTag(t.locale), { dateStyle: "medium", timeZone: "UTC" }).format(
      new Date(`${value}T00:00:00Z`)
    );
  }
  if (field.type === "number" && field.unit) return `${value} ${field.unit}`;
  return String(value);
}
