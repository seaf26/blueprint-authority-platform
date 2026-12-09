import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

// Owner decision 7 Dec 2026: installable web app (add to home screen) first, no app-store app.

test("manifest names the app, opens the dashboard standalone and uses the brand colours", async () => {
  const manifest = await read("src/app/manifest.ts");
  const config = await read("src/lib/pwa/install-config.ts");
  const appConfig = await read("src/config/app-config.ts");
  const globals = await read("src/app/globals.css");

  assert.match(manifest, /name: APP_CONFIG\.name,/);
  assert.match(appConfig, /name: "Blueprint Authority",/);
  assert.match(manifest, /short_name: "Blueprint",/);
  assert.match(manifest, /start_url: "\/dashboard",/);
  assert.match(manifest, /display: "standalone",/);
  assert.match(manifest, /background_color: PWA_COLORS\.paper,/);
  assert.match(manifest, /theme_color: PWA_COLORS\.ink,/);

  // The colours are the default light theme tokens, not a new palette.
  assert.match(config, /ink: "#141413"/);
  assert.match(config, /paper: "#fafaf8"/);
  assert.match(globals, /--primary: #141413;/);
  assert.match(globals, /--background: #fafaf8;/);
});

test("manifest lists 192 and 512 icons plus maskable ones drawn from the brand mark", async () => {
  const manifest = await read("src/app/manifest.ts");
  const config = await read("src/lib/pwa/install-config.ts");
  const image = await read("src/lib/pwa/brand-icon-image.tsx");
  const mark = await read("src/components/brand-mark.tsx");

  for (const [name, size, purpose] of [
    ["icon-192.png", 192, "any"],
    ["icon-512.png", 512, "any"],
    ["maskable-192.png", 192, "maskable"],
    ["maskable-512.png", 512, "maskable"],
  ]) {
    assert.match(config, new RegExp(`"${name.replace(".", "\\.")}": \\{ size: ${size}, purpose: "${purpose}"`));
  }
  assert.match(manifest, /sizes: `\$\{size\}x\$\{size\}`/);
  assert.match(manifest, /type: "image\/png"/);
  assert.match(manifest, /purpose,/);

  // Same geometry as the shared BrandMark component: no new artwork.
  for (const shape of [
    'd="M10 3v7.5H3"',
    'd="M10 14.5V21"',
    'd="M14 10.5h7"',
    'height="18" rx="2.5" width="18" x="3" y="3"',
  ]) {
    assert.ok(mark.includes(shape), `brand mark has ${shape}`);
    assert.ok(image.includes(shape), `icon uses ${shape}`);
  }
});

test("dashboard layout registers the service worker from a small client component", async () => {
  const layout = await read("src/app/(main)/dashboard/layout.tsx");
  const registration = await read("src/app/(main)/dashboard/_components/service-worker-registration.tsx");
  assert.match(layout, /<ServiceWorkerRegistration \/>/);
  assert.match(registration, /^"use client";/);
  assert.match(registration, /navigator\.serviceWorker\.register\("\/sw\.js", \{ scope: "\/" \}\)/);
});

/** Runs public/sw.js in a sandbox with a fake cache and network, and records what it does. */
async function loadWorker({ online = true } = {}) {
  const source = await read("public/sw.js");
  const listeners = {};
  const stored = new Map();
  const puts = [];
  const opened = [];
  const cache = {
    keys: async () => [],
    delete: async () => true,
    match: async (request) => stored.get(typeof request === "string" ? request : new URL(request.url).pathname),
    addAll: async (urls) => {
      for (const url of urls) stored.set(url, `cached:${url}`);
    },
    put: async (request, response) => {
      const path = new URL(request.url).pathname;
      puts.push(path);
      stored.set(path, response);
    },
  };
  const caches = {
    open: async (name) => {
      opened.push(name);
      return cache;
    },
    keys: async () => ["ba-static-v0", "ba-static-v2"],
    delete: async () => true,
    match: async (request) => stored.get(typeof request === "string" ? request : new URL(request.url).pathname),
  };
  const fetch = async (request) => {
    if (!online) throw new TypeError("offline");
    return { ok: true, type: "basic", clone: () => ({ copyOf: request.url }), body: `network:${request.url}` };
  };
  const self = {
    location: new URL("https://app.example.test/"),
    addEventListener: (type, handler) => {
      listeners[type] = handler;
    },
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
  };
  vm.runInNewContext(source, { self, caches, fetch, URL, Promise, Response: { error: () => "network-error" } });

  const dispatch = (path, { mode = "cors", method = "GET" } = {}) => {
    const request = { url: new URL(path, "https://app.example.test/").href, mode, method };
    let responded = null;
    const waits = [];
    listeners.fetch({
      request,
      respondWith: (value) => (responded = Promise.resolve(value)),
      waitUntil: (p) => waits.push(p),
    });
    return { responded, settle: async () => [await responded, await Promise.all(waits)][0] };
  };
  return { listeners, dispatch, puts, stored, opened };
}

test("service worker never caches or answers /api/ requests", async () => {
  const worker = await loadWorker();
  for (const path of ["/api/contracts/abc/site-ncrs", "/api/auth/session", "/api/projects?limit=5", "/api"]) {
    const event = worker.dispatch(path);
    assert.equal(event.responded, null, `${path} goes straight to the network, untouched`);
  }
  for (const method of ["POST", "PUT", "DELETE"]) {
    assert.equal(worker.dispatch("/api/contracts/abc/site-ncrs/raise", { method }).responded, null);
  }
  assert.deepEqual(worker.puts, []);
});

test("service worker never caches signed-in dashboard pages or their data requests", async () => {
  const worker = await loadWorker();
  for (const path of ["/dashboard", "/dashboard/site/inspections/123", "/dashboard/sites", "/auth/v2/login"]) {
    // Page loads go to the network and are never written to the cache.
    const navigation = worker.dispatch(path, { mode: "navigate" });
    assert.ok(navigation.responded, `${path} navigation is answered from the network`);
    const response = await navigation.settle();
    assert.equal(response.body, `network:https://app.example.test${path}`);
    // In-app (RSC / prefetch) requests for the same paths are left alone.
    assert.equal(worker.dispatch(`${path}${path.includes("?") ? "&" : "?"}_rsc=1`).responded, null);
    assert.equal(worker.dispatch(path).responded, null);
  }
  assert.deepEqual(worker.puts, [], "no dashboard, sign-in or RSC response is stored");
});

test("service worker keeps only the Site page itself for no-signal opening, in its own cache", async () => {
  const worker = await loadWorker();
  await worker.dispatch("/dashboard/site?contractId=x&projectId=y", { mode: "navigate" }).settle();
  assert.deepEqual(worker.puts, ["/dashboard/site"]);
  assert.ok(worker.opened.includes("ba-site-page-v1"), "kept apart so sign-out and the 7-day rule can delete it");
  // In-app data requests for the Site page are still never answered or stored.
  assert.equal(worker.dispatch("/dashboard/site?contractId=x&_rsc=1").responded, null);

  const offline = await loadWorker({ online: false });
  offline.stored.set("/dashboard/site", "kept:site");
  const page = await offline.dispatch("/dashboard/site?contractId=x", { mode: "navigate" }).settle();
  assert.equal(page, "kept:site", "with no signal the kept Site page opens");
});

test("signing out and the 7-day rule delete the kept Site page with the rest of the offline data", async () => {
  const store = await read("src/lib/offline/idb-store.mjs");
  assert.match(store, /export const SITE_PAGE_CACHE = "ba-site-page-v1";/);
  assert.match(store, /await caches\.delete\(SITE_PAGE_CACHE\)/);
  const worker = await read("public/sw.js");
  assert.match(worker, /const SITE_PAGE_CACHE = "ba-site-page-v1";/);
  const client = await read("src/lib/offline/client.ts");
  assert.match(client, /if \(body\?\.authenticated === true\) await markSynced/, "a kept page is not a sync");
});

test("service worker keeps only the fixed public files and shows the offline page when the network is down", async () => {
  const worker = await loadWorker();
  await new Promise((resolve) => worker.listeners.install({ waitUntil: (p) => p.then(resolve) }));
  assert.deepEqual([...worker.stored.keys()].sort(), [
    "/favicon.ico",
    "/manifest.webmanifest",
    "/offline.html",
    "/pwa-icons/icon-192.png",
    "/pwa-icons/icon-512.png",
    "/pwa-icons/maskable-192.png",
    "/pwa-icons/maskable-512.png",
  ]);

  await worker.dispatch("/pwa-icons/icon-192.png").settle();
  assert.deepEqual(worker.puts, ["/pwa-icons/icon-192.png"]);
  // Build files go to their own capped cache so the kept Site page can run; other paths are not stored.
  await worker.dispatch("/_next/static/chunks/app/layout.js").settle();
  assert.ok(worker.opened.includes("ba-site-build-v1"));
  assert.equal(worker.dispatch("/pwa-icons/icon-192.png?v=2").responded, null);

  const offline = await loadWorker({ online: false });
  await new Promise((resolve) => offline.listeners.install({ waitUntil: (p) => p.then(resolve) }));
  const page = await offline.dispatch("/dashboard/site", { mode: "navigate" }).settle();
  assert.equal(page, "cached:/offline.html");
});

test("offline page is static, bilingual and holds no project data", async () => {
  const page = await read("public/offline.html");
  assert.match(page, /<section lang="en" dir="ltr">/);
  assert.match(page, /<section lang="ar" dir="rtl">/);
  // Its one script only lists the Site pages kept on this phone; it fetches nothing.
  assert.doesNotMatch(page, /fetch\(|XMLHttpRequest|\/api\//);
  assert.match(page, /caches\s+\.open\("ba-site-page-v1"\)/);
});
