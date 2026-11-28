"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, CloudOff, RefreshCw, X } from "lucide-react";
import { runQueued } from "@/lib/offline-actions";
import { dequeue, isNetworkError, onQueueChange, parseQueue, queuedFor, queueSnapshot } from "@/lib/offline-queue";
import { formatDateTime } from "@/i18n/format";
import { useT } from "@/i18n/client";

/** Pages are saved ahead of need at most this often (ms). */
const PREFETCH_EVERY = 6 * 60 * 60 * 1000;
const PREFETCH_KEY = "biolims-offline-prefetched";

/**
 * Says plainly when the app is offline and what that means, lists changes
 * waiting to be sent, sends them when the connection is back, and keeps the
 * device's saved pages fresh while online.
 */
export function OfflineStatus({ userId }: { userId: string }) {
  const t = useT();
  const router = useRouter();
  const browserOnline = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  // The worker answered this page from a saved copy: the server is out of
  // reach even if the browser says it's online.
  const [fromCopy, setFromCopy] = useState<string | null>(null);
  const online = browserOnline && !fromCopy;
  const raw = useSyncExternalStore(onQueueChange, queueSnapshot, () => "[]");
  const pending = useMemo(() => parseQueue(raw, userId), [raw, userId]);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [open, setOpen] = useState(false);
  const busy = useRef(false);

  const sync = useCallback(async () => {
    if (busy.current || !navigator.onLine) return;
    const items = queuedFor(userId);
    if (items.length === 0) return;
    busy.current = true;
    setSyncing(true);
    let sent = 0;
    try {
      for (const item of items) {
        try {
          const result = await runQueued(item.kind, item.args);
          if (result.error) {
            // The server said no (not enough left by now, a well taken…):
            // say so, and don't retry something that will never go through.
            toast.error(t("offline.rejectedItem", { what: item.label, when: formatDateTime(item.at, t.locale) }), {
              description: result.error,
              duration: 20000,
            });
          } else {
            sent += 1;
          }
          dequeue(item.id);
        } catch (err) {
          if (isNetworkError(err)) break; // still no connection; try again later
          throw err;
        }
      }
    } finally {
      busy.current = false;
      setSyncing(false);
    }
    if (sent) {
      toast.success(t("offline.syncedAll", { count: sent }));
      router.refresh();
    }
  }, [userId, t, router]);

  // Back online, opened with a connection, or something new queued: send.
  useEffect(() => {
    if (!online || pending.length === 0) return;
    const id = setTimeout(() => void sync(), 0);
    return () => clearTimeout(id);
  }, [online, pending.length, sync]);

  // While online, keep the pages people need saved on the device, so they
  // open offline even if nobody visited them first.
  useEffect(() => {
    if (!online) return;
    const last = Number(localStorage.getItem(PREFETCH_KEY) ?? 0);
    if (Date.now() - last < PREFETCH_EVERY) return;
    const id = setTimeout(() => void savePagesAhead(), 4000); // after the page settles
    return () => clearTimeout(id);
  }, [online]);

  useEffect(() => {
    const worker = navigator.serviceWorker?.controller;
    if (!worker) return;
    const channel = new MessageChannel();
    channel.port1.onmessage = (e) => setFromCopy(typeof e.data === "string" ? e.data : null);
    worker.postMessage({ type: "saved-at?", url: location.href }, [channel.port2]);
    return () => channel.port1.close();
  }, []);

  // Offline, the page on screen may be a saved copy: say from when.
  useEffect(() => {
    if (fromCopy) return setLater(setSavedAt, fromCopy);
    if (online || !("caches" in window)) return;
    void caches
      .open("biolims-pages-v1")
      .then((cache) => cache.match(location.href, { ignoreSearch: true }))
      .then((hit) => setSavedAt(hit?.headers.get("x-biolims-saved-at") ?? null))
      .catch(() => {});
  }, [online, fromCopy]);

  const list = open && pending.length > 0 && (
    <ul className="mt-2 space-y-1 border-t border-white/25 pt-2">
      {pending.map((item) => (
        <li key={item.id} className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          <span className="shrink-0 opacity-80">{formatDateTime(item.at, t.locale)}</span>
          <button
            type="button"
            className="rounded p-0.5 hover:bg-white/20"
            aria-label={t("offline.discard", { what: item.label })}
            title={t("offline.discard", { what: item.label })}
            onClick={() => dequeue(item.id)}
          >
            <X className="size-3.5" />
          </button>
        </li>
      ))}
    </ul>
  );

  const toggle = pending.length > 0 && (
    <button
      type="button"
      className="ms-1 inline-flex items-center gap-0.5 font-medium underline underline-offset-2"
      onClick={() => setOpen((o) => !o)}
    >
      {t("offline.waitingCount", { count: pending.length })}
      <ChevronDown className={open ? "size-3.5 rotate-180" : "size-3.5"} />
    </button>
  );

  if (!online) {
    return (
      <div role="status" className="sticky top-0 z-40 bg-amber-600 px-4 py-2 text-xs text-white">
        <div className="flex items-start gap-2">
          <CloudOff className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong className="font-semibold">{t("offline.title")}</strong>{" "}
            {savedAt ? t("offline.savedCopy", { when: formatDateTime(savedAt, t.locale) }) : t("offline.notSaved")}{" "}
            {t("offline.whatWorks")}
            {toggle}
          </span>
        </div>
        {list}
      </div>
    );
  }

  if (pending.length > 0) {
    return (
      <div role="status" className="sticky top-0 z-40 bg-sky-600 px-4 py-1.5 text-xs text-white">
        <div className="flex items-center gap-2">
          <RefreshCw className={syncing ? "size-3.5 animate-spin" : "size-3.5"} />
          <span>{t("offline.sendingAll", { count: pending.length })}</span>
          {toggle}
          {!syncing && (
            <button type="button" className="ms-auto underline" onClick={() => void sync()}>
              {t("offline.retry")}
            </button>
          )}
        </div>
        {list}
      </div>
    );
  }
  return null;
}

/** Ask the worker to save the pages this person is likely to need offline. */
async function savePagesAhead() {
  const worker = navigator.serviceWorker?.controller;
  if (!worker) return;
  try {
    const res = await fetch("/api/offline/pages", { cache: "no-store" });
    if (!res.ok) return;
    const { urls } = (await res.json()) as { urls: string[] };
    worker.postMessage({ type: "save-pages", urls });
    localStorage.setItem(PREFETCH_KEY, String(Date.now()));
  } catch {
    // Offline after all; next time.
  }
}

function setLater(set: (v: string) => void, value: string) {
  const id = setTimeout(() => set(value), 0);
  return () => clearTimeout(id);
}

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}
