/** Whether a value falls outside the analyte's normal range: "low", "high" or null. */
export function flagResult(value: string, refLow: string | null, refHigh: string | null) {
  const n = Number(value.replace(",", "."));
  if (!value.trim() || !Number.isFinite(n)) return null;
  if (refLow !== null && n < Number(refLow)) return "low" as const;
  if (refHigh !== null && n > Number(refHigh)) return "high" as const;
  return null;
}
