/*
 * Blueprint Authority service worker — installability only.
 *
 * Privacy rule: this worker must NEVER store API responses (/api/...) or signed-in dashboard pages
 * (/dashboard...), because those hold private project data. Only a fixed list of public files (the
 * offline page, the app icons and the manifest) is ever written to the cache. Everything else goes
 * straight to the network, untouched. When a page load fails with no network, the offline page is shown.
 */

const CACHE_NAME = "ba-static-v2";
const OFFLINE_URL = "/offline.html";

/** The only files this worker ever stores. All public; none hold account or project data. */
const STATIC_PATHS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/favicon.ico",
  "/pwa-icons/icon-192.png",
  "/pwa-icons/icon-512.png",
  "/pwa-icons/maskable-192.png",
  "/pwa-icons/maskable-512.png",
];

/** Paths that hold private data: never cached, never served from the cache. */
const NEVER_CACHE_PREFIXES = ["/api/", "/dashboard", "/auth/"];

function isPrivatePath(pathname) {
  return NEVER_CACHE_PREFIXES.some((prefix) => pathname === prefix.replace(/\/$/, "") || pathname.startsWith(prefix));
}

function isCacheableStatic(url) {
  if (url.origin !== self.location.origin) return false;
  if (isPrivatePath(url.pathname)) return false;
  if (url.search !== "") return false;
  return STATIC_PATHS.includes(url.pathname);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_PATHS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Page loads: always from the network and never stored. Offline page only when the network is down.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // API calls, dashboard data (including RSC fetches), build files and anything else: leave to the browser.
  if (!isCacheableStatic(url)) return;

  // The fixed public files: network first so updates arrive at once; cached copy only when offline.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached ?? Response.error())),
  );
});
