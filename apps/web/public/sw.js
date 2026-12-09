/*
 * Blueprint Authority service worker — installability, plus the Site page on a phone with no signal (spec 347).
 *
 * Privacy rule: this worker NEVER stores API responses (/api/...), sign-in pages or any signed-in page except one: the
 * Site page itself (/dashboard/site, exactly), which the owner decided on 9 Dec 2026 a site engineer's phone may keep so
 * it opens with no signal. That copy is the person's own last online load, kept in its own cache that the app deletes on
 * sign-out and after 7 days without sync (src/lib/offline/idb-store.mjs). The build files it needs (/_next/static, public
 * and the same for everyone) go in a capped cache beside it. Everything else goes straight to the network, untouched.
 * When a page load fails with no network and no kept Site page fits, the offline page is shown.
 */

const CACHE_NAME = "ba-static-v2";
/** The kept Site page, one entry per contract opened online. Deleted by the app on sign-out and by the 7-day rule. */
const SITE_PAGE_CACHE = "ba-site-page-v1";
/** Public build files the kept Site page needs to run. Capped so old builds do not pile up. */
const SITE_BUILD_CACHE = "ba-site-build-v1";
const SITE_BUILD_LIMIT = 400;
const SITE_PAGE_PATH = "/dashboard/site";
const KEPT_CACHES = [CACHE_NAME, SITE_PAGE_CACHE, SITE_BUILD_CACHE];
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
      .then((names) =>
        Promise.all(names.filter((name) => !KEPT_CACHES.includes(name)).map((name) => caches.delete(name))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // The Site page: from the network, and a copy kept for no-signal opening (spec 347 phase 6).
  if (request.mode === "navigate" && url.pathname === SITE_PAGE_PATH && !url.searchParams.has("_rsc")) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const signedIn = response.ok && response.type === "basic" && !response.redirected;
          const copy = signedIn ? response.clone() : null;
          event.waitUntil(
            caches
              .open(SITE_PAGE_CACHE)
              // Signed out or refused: drop the old copy rather than keep showing it.
              .then((cache) => (copy ? cache.put(request, copy) : cache.delete(request))),
          );
          return response;
        })
        .catch(() =>
          caches
            .open(SITE_PAGE_CACHE)
            .then((cache) => cache.match(request, { ignoreVary: true }))
            .then((kept) => kept ?? caches.match(OFFLINE_URL)),
        ),
    );
    return;
  }

  // Other page loads: always from the network and never stored. Offline page only when the network is down.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // Public build files: network first, a capped copy kept so the kept Site page can run with no signal.
  if (url.pathname.startsWith("/_next/static/") && url.search === "") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === "basic") {
            const copy = response.clone();
            event.waitUntil(
              caches.open(SITE_BUILD_CACHE).then(async (cache) => {
                await cache.put(request, copy);
                const keys = await cache.keys();
                await Promise.all(
                  keys.slice(0, Math.max(0, keys.length - SITE_BUILD_LIMIT)).map((key) => cache.delete(key)),
                );
              }),
            );
          }
          return response;
        })
        .catch(() =>
          caches
            .open(SITE_BUILD_CACHE)
            .then((cache) => cache.match(request))
            .then((cached) => cached ?? Response.error()),
        ),
    );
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
