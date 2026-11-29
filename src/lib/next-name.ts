/**
 * The name to suggest for the next record in a run: a trailing number counts up
 * ("plasma aliquot 1" → "plasma aliquot 2", "T-09" → "T-10"), keeping its zero
 * padding; anything else is left for the person to type.
 */
export function nextName(name: string): string {
  const m = /^(.*?)(\d+)(\s*)$/.exec(name);
  if (!m) return "";
  const [, head, digits] = m;
  const next = String(Number(digits) + 1).padStart(digits.length, "0");
  return `${head}${next}`;
}
