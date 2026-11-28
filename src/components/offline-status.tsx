"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CloudOff, RefreshCw } from "lucide-react";
import { consumeInventoryAction } from "@/app/(app)/inventory/actions";
import { dequeue, isNetworkError, onQueueChange, parseQueue, queuedFor, queueSnapshot } from "@/lib/offline-queue";
import { formatDateTime } from "@/i18n/format";
import { useT } from "@/i18n/client";

/**
 * Says plainly when the app is offline — and what that means — and sends
 * stock use recorded offline once the connection is back.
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

  const sync = useCallback(async () => {
    if (!navigator.onLine) return;
    const batches = queuedFor(userId);
    if (batches.length === 0) return;
    setSyncing(true);
    let sent = 0;
    for (const batch of batches) {
      try {
        const result = await consumeInventoryAction(batch.entries.map(({ entityId, amount }) => ({ entityId, amount })));
        if (result.error) {
          // The server said no (e.g. not enough left by now): tell them, and
          // don't retry something that will never go through.
          toast.error(t("offline.rejected", { when: formatDateTime(batch.at, t.locale) }), {
            description: result.error,
            duration: 15000,
          });
        } else {
          sent += batch.entries.length;
        }
        dequeue(batch.id);
      } catch (err) {
        if (isNetworkError(err)) break; // still offline after all; try again later
        throw err;
      }
    }
    setSyncing(false);
    if (sent) {
      toast.success(t("offline.synced", { count: sent }));
      router.refresh();
    }
  }, [userId, t, router]);

  // Back online (or opened with a connection): send what's waiting.
  useEffect(() => {
    if (!online) return;
    const id = setTimeout(() => void sync(), 0);
    return () => clearTimeout(id);
  }, [online, sync]);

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
    if (fromCopy) return setSavedAtOnce(setSavedAt, fromCopy);
    if (online || !("caches" in window)) return;
    void caches
      .open("biolims-pages-v1")
      .then((cache) => cache.match(location.href, { ignoreSearch: true }))
      .then((hit) => setSavedAt(hit?.headers.get("x-biolims-saved-at") ?? null))
      .catch(() => {});
  }, [online, fromCopy]);

  const count = pending.reduce((n, b) => n + b.entries.length, 0);

  if (!online) {
    return (
      <div role="status" className="sticky top-0 z-40 flex items-start gap-2 bg-amber-600 px-4 py-2 text-xs text-white">
        <CloudOff className="mt-0.5 size-4 shrink-0" />
        <span>
          <strong className="font-semibold">{t("offline.title")}</strong>{" "}
          {savedAt ? t("offline.savedCopy", { when: formatDateTime(savedAt, t.locale) }) : t("offline.notSaved")}{" "}
          {t("offline.whatWorks")}
          {count > 0 && <> {t("offline.waiting", { count })}</>}
        </span>
      </div>
    );
  }

  if (count > 0) {
    return (
      <div role="status" className="sticky top-0 z-40 flex items-center gap-2 bg-sky-600 px-4 py-1.5 text-xs text-white">
        <RefreshCw className={syncing ? "size-3.5 animate-spin" : "size-3.5"} />
        <span>{t("offline.sending", { count })}</span>
        {!syncing && (
          <button type="button" className="ms-auto underline" onClick={() => void sync()}>
            {t("offline.retry")}
          </button>
        )}
      </div>
    );
  }
  return null;
}

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** Set once, outside the effect's synchronous body. */
function setSavedAtOnce(set: (v: string) => void, value: string) {
  const id = setTimeout(() => set(value), 0);
  return () => clearTimeout(id);
}
