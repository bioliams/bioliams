/**
 * BioLIMS service worker.
 *
 * Works offline without pretending to be online. Every page load still goes
 * to the network first, so whatever's on screen is current whenever there's a
 * connection. Each page that loads is also kept on the device, so with no
 * connection the pages you've opened still open — as saved copies, which the
 * app labels as such with the time they were saved (see PwaProvider), so
 * nobody mistakes an old freezer layout for the current one.
 *
 * Sign-in and API calls are never kept, and signing out clears the saved
 * pages. Changes still need the server, except stock use, which the app
 * queues on the device and sends when the connection is back.
 */
const VERSION = "biolims-v2";
// Saved pages outlive app updates: they're data, not code.
const PAGES = "biolims-pages-v1";
const MAX_PAGES = 150;
const SHELL = ["/offline", "/icon-192.png", "/icon-512.png", "/manifest.webmanifest"];
const NEVER_SAVE = ["/sign-in", "/sign-up", "/accept-invite", "/onboarding", "/api/", "/offline"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== VERSION && k !== PAGES).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

/** Keep a copy of a page that just loaded, stamped with when. */
async function savePage(request, response) {
  const url = new URL(request.url);
  if (NEVER_SAVE.some((p) => url.pathname.startsWith(p))) return;
  if (!response.ok || response.redirected) return;
  if (!(response.headers.get("content-type") || "").includes("text/html")) return;
  const headers = new Headers(response.headers);
  headers.set("x-biolims-saved-at", new Date().toISOString());
  const copy = new Response(await response.blob(), { status: response.status, headers });
  const cache = await caches.open(PAGES);
  // Keyed without the query's cache-busters, so the same page is one entry.
  await cache.put(url.origin + url.pathname + url.search, copy);
  const keys = await cache.keys();
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_PAGES))) await cache.delete(old);
}

// Pages answered from saved copies in this session, url → saved-at. The app
// asks, because the browser can claim to be online while the server is
// unreachable — and then only the worker knows the page is an old copy.
const servedSaved = new Map();

self.addEventListener("message", (event) => {
  if (event.data?.type !== "saved-at?") return;
  const url = new URL(event.data.url);
  event.ports[0]?.postMessage(servedSaved.get(url.pathname + url.search) ?? null);
});

async function savedPage(request) {
  const url = new URL(request.url);
  const cache = await caches.open(PAGES);
  return (
    (await cache.match(url.origin + url.pathname + url.search)) ||
    (await cache.match(url.origin + url.pathname, { ignoreSearch: true }))
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return; // never touch changes
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Page loads: network first; the saved copy, then the offline page, as fallbacks.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          servedSaved.delete(url.pathname + url.search);
          event.waitUntil(savePage(request, response.clone()));
          return response;
        })
        .catch(async () => {
          const saved = await savedPage(request);
          if (!saved) return caches.match("/offline");
          servedSaved.set(url.pathname + url.search, saved.headers.get("x-biolims-saved-at"));
          return saved;
        })
    );
    return;
  }

  // Build output is content-hashed, so serving it from cache is always correct;
  // icons and branding change rarely and are harmless if a version behind.
  const isAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/branding/") ||
    SHELL.includes(url.pathname) ||
    /\.(png|svg|webp|ico|woff2?)$/.test(url.pathname);
  if (isAsset) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(VERSION).then((cache) => cache.put(request, copy));
            }
            return response;
          })
      )
    );
  }
});
