/**
 * The phone's offline store (spec 347): one IndexedDB database holding unsent site work ("items") and small facts
 * such as the last time the phone reached the server ("meta"). Wiping deletes the whole database: on sign-out and by
 * the 7-day rule (owner decision 9 Dec 2026).
 */

export const OFFLINE_DB = "ba-offline";
const VERSION = 1;

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_DB, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("items")) db.createObjectStore("items", { keyPath: "id" });
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run(storeName, mode, action) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const request = action(tx.objectStore(storeName));
      let value;
      if (request) request.onsuccess = () => (value = request.result);
      tx.oncomplete = () => resolve(value);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** The outbox store backed by IndexedDB. */
export function idbStore() {
  return {
    all: () => run("items", "readonly", (store) => store.getAll()).then((items) => items ?? []),
    put: (item) => run("items", "readwrite", (store) => store.put(item)).then(() => undefined),
    delete: (id) => run("items", "readwrite", (store) => store.delete(id)).then(() => undefined),
    getMeta: (key) => run("meta", "readonly", (store) => store.get(key)),
    setMeta: (key, value) => run("meta", "readwrite", (store) => store.put(value, key)).then(() => undefined),
    clear: wipeOfflineData,
  };
}

/** The service worker's kept Site page (public/sw.js): private, so it goes with everything else. */
export const SITE_PAGE_CACHE = "ba-site-page-v1";

/** Deletes everything the app keeps on this phone for offline use. Never throws; resolves once done or blocked. */
export async function wipeOfflineData() {
  if (typeof caches !== "undefined") await caches.delete(SITE_PAGE_CACHE).catch(() => false);
  if (typeof indexedDB === "undefined") return;
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(OFFLINE_DB);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}
