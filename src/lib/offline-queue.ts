/**
 * Changes made with no connection, kept on this device until they can be
 * sent — in the order they were made, so "register the tube, then use some of
 * it" arrives in that order.
 *
 * Each entry carries the user who made it, and is only ever sent while that
 * same person is signed in, so a shared bench laptop can't file one person's
 * work under another's name. What each kind of entry does is in
 * offline-actions.ts; this file only stores them.
 */

export type OfflineKind =
  | "consume"
  | "discard"
  | "return"
  | "transfer"
  | "custody"
  | "createEntity"
  | "updateEntity"
  | "saveResults"
  | "biobankRequest"
  | "biobankStatus";

export interface QueuedAction {
  id: string;
  userId: string;
  /** When it was done on the device. */
  at: string;
  kind: OfflineKind;
  /** The server action's arguments, exactly as they'd have been sent. */
  args: unknown[];
  /** What it was, in words, for the "waiting to send" list. */
  label: string;
}

const KEY = "biolims-offline-queue";
/** Where the first version (stock use only) kept its queue. */
const LEGACY_KEY = "biolims-offline-use";
const EVENT = "biolims-offline-queue";

function read(): QueuedAction[] {
  if (typeof localStorage === "undefined") return [];
  migrateLegacy();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function write(list: QueuedAction[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(EVENT));
}

/** Stock use queued by the first version becomes ordinary "consume" entries. */
function migrateLegacy() {
  const old = localStorage.getItem(LEGACY_KEY);
  if (!old) return;
  try {
    const batches = JSON.parse(old) as {
      id: string;
      userId: string;
      at: string;
      entries: { entityId: string; amount: string; name: string; unit: string }[];
    }[];
    const current = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    const converted: QueuedAction[] = batches.map((b) => ({
      id: b.id,
      userId: b.userId,
      at: b.at,
      kind: "consume",
      args: [b.entries.map(({ entityId, amount }) => ({ entityId, amount }))],
      label: b.entries.map((e) => `${e.name} ${e.amount} ${e.unit}`).join(", "),
    }));
    localStorage.setItem(KEY, JSON.stringify([...converted, ...(Array.isArray(current) ? current : [])]));
  } catch {
    // Unreadable: nothing we can recover.
  }
  localStorage.removeItem(LEGACY_KEY);
}

export function queuedFor(userId: string) {
  return read().filter((q) => q.userId === userId);
}

export function enqueue(userId: string, kind: OfflineKind, args: unknown[], label: string) {
  const item: QueuedAction = { id: crypto.randomUUID(), userId, at: new Date().toISOString(), kind, args, label };
  write([...read(), item]);
  return item;
}

export function dequeue(id: string) {
  write(read().filter((q) => q.id !== id));
}

/** Call back whenever the queue changes, in this tab or another. */
export function onQueueChange(cb: () => void) {
  const storage = (e: StorageEvent) => e.key === KEY && cb();
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", storage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", storage);
  };
}

/** The raw stored queue, as a stable snapshot for useSyncExternalStore. */
export function queueSnapshot() {
  if (typeof localStorage === "undefined") return "[]";
  migrateLegacy();
  return localStorage.getItem(KEY) ?? "[]";
}

export function parseQueue(raw: string, userId: string): QueuedAction[] {
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((q: QueuedAction) => q.userId === userId) : [];
  } catch {
    return [];
  }
}

/** A failed server call that means "no connection", not "the server said no". */
export function isNetworkError(err: unknown) {
  return (
    (typeof navigator !== "undefined" && !navigator.onLine) ||
    (err instanceof TypeError && /fetch|network|load failed/i.test(err.message))
  );
}
