/**
 * Stock use recorded with no connection, kept on this device until it can be
 * sent. At a -80 freezer out of Wi-Fi range, "I took 2 vials" must not be
 * lost, and must not wait for someone to remember it later.
 *
 * Each batch carries the user who recorded it, and is only ever sent while
 * that same person is signed in — so a shared bench laptop can't file one
 * person's usage under another's name.
 */

export interface QueuedUse {
  id: string;
  userId: string;
  /** When it was recorded on the device. */
  at: string;
  entries: { entityId: string; amount: string; name: string; unit: string }[];
}

const KEY = "biolims-offline-use";
const EVENT = "biolims-offline-queue";

function read(): QueuedUse[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function write(list: QueuedUse[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(EVENT));
}

export function queuedFor(userId: string) {
  return read().filter((q) => q.userId === userId);
}

export function enqueueUse(userId: string, entries: QueuedUse["entries"]) {
  const item: QueuedUse = { id: crypto.randomUUID(), userId, at: new Date().toISOString(), entries };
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

/** A failed server call that means "no connection", not "the server said no". */
export function isNetworkError(err: unknown) {
  return (
    (typeof navigator !== "undefined" && !navigator.onLine) ||
    (err instanceof TypeError && /fetch|network|load failed/i.test(err.message))
  );
}

/** The raw stored queue, as a stable snapshot for useSyncExternalStore. */
export function queueSnapshot() {
  return typeof localStorage === "undefined" ? "[]" : (localStorage.getItem(KEY) ?? "[]");
}

export function parseQueue(raw: string, userId: string): QueuedUse[] {
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((q: QueuedUse) => q.userId === userId) : [];
  } catch {
    return [];
  }
}
