/**
 * A backup freezer sits right under the freezer it copies, whatever the names
 * say ("Back up" would otherwise sort above "Main freezer"). Everything else
 * keeps the order it came in.
 */
export function backupsAfterMain<T extends { id: string; mirrorOfId?: string | null }>(list: T[]): T[] {
  const ids = new Set(list.map((l) => l.id));
  const isBackupHere = (l: T) => Boolean(l.mirrorOfId && ids.has(l.mirrorOfId));
  const out: T[] = [];
  for (const l of list) {
    if (isBackupHere(l)) continue;
    out.push(l, ...list.filter((b) => isBackupHere(b) && b.mirrorOfId === l.id));
  }
  return out;
}
