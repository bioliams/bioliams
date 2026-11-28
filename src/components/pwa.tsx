"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { MonitorDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";

/** Chrome/Edge's install prompt, held until someone asks to install. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// The browser fires `beforeinstallprompt` once, often before any button has
// mounted, so it's caught here at module level and handed out on demand.
let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // keep it for our own button
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
}

function useInstallPrompt() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => deferred,
    () => null
  );
}

/**
 * "Install app" in the header, whenever the browser can install BioLIMS as a
 * desktop or home-screen app (Chrome and Edge on desktop and Android). Hidden
 * once installed, and in browsers that don't offer it.
 */
export function InstallAppButton() {
  const t = useT();
  const prompt = useInstallPrompt();
  if (!prompt) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      className="gap-1.5"
      title={t("nav.installHint")}
      onClick={async () => {
        await prompt.prompt();
        await prompt.userChoice;
        deferred = null;
        notify();
      }}
    >
      <MonitorDown className="size-4" />
      <span className="hidden sm:inline">{t("nav.install")}</span>
    </Button>
  );
}

/**
 * Registers the service worker and warns when the connection drops.
 *
 * The warning matters more than the caching: someone recording usage at a
 * -80 freezer, out of Wi-Fi range, needs to know their next tap won't save
 * rather than discover it later from a missing audit entry.
 */
export function PwaProvider() {
  const t = useT();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      if (process.env.NODE_ENV === "production") {
        navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      } else {
        // Dev builds reuse file names with new contents, so a cache-first worker
        // would keep serving yesterday's code. Clear any left from a prod run.
        navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
      }
    }

    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      className="sticky top-0 z-50 bg-destructive px-4 py-1.5 text-center text-xs font-medium text-white"
    >
      {t("nav.offline")}
    </div>
  );
}
