"use client";

import { idbStore, wipeOfflineData } from "./idb-store.mjs";
import { enforceExpiry, markSynced, type OutboxItem, type OutboxStore, runOutbox } from "./outbox.mjs";

/** Fired after the outbox changes (saved, sent, refused, removed) so lists on screen refresh. */
export const OUTBOX_UPDATED = "ba-outbox-updated";
/** Fired to ask the sender to try now (new item saved, "Send now" pressed). */
export const OUTBOX_SEND_NOW = "ba-outbox-send-now";

let store: OutboxStore | null = null;
export function outboxStore(): OutboxStore | null {
  if (typeof indexedDB === "undefined") return null;
  store ??= idbStore();
  return store;
}

function csrf() {
  const match = document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

/** True only when the browser says it has no network ("unknown" counts as online, so the network is tried first). */
export function phoneIsOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

export function announceOutbox() {
  window.dispatchEvent(new Event(OUTBOX_UPDATED));
}

/** Keeps one piece of site work on the phone and asks the sender to try. False when the phone cannot store it. */
export async function queueOutboxItem(item: OutboxItem): Promise<boolean> {
  const target = outboxStore();
  if (!target) return false;
  try {
    await target.put(item);
  } catch {
    return false;
  }
  announceOutbox();
  window.dispatchEvent(new Event(OUTBOX_SEND_NOW));
  return true;
}

let running: Promise<void> | null = null;
/** One sending round; rounds never overlap. */
export function sendOutboxNow(): Promise<void> {
  const target = outboxStore();
  if (!target) return Promise.resolve();
  running ??= (async () => {
    try {
      await runOutbox({ store: target, fetch: window.fetch.bind(window), csrf, now: () => new Date() });
    } catch {
      // A broken store must not break the page; the next round tries again.
    } finally {
      running = null;
      announceOutbox();
    }
  })();
  return running;
}

/**
 * On page start: apply the 7-day wipe, then note that this page came from the server. Phase 6 caches Site pages for
 * offline opening; then this must only mark synced after a real server answer.
 */
export async function startOutbox(): Promise<void> {
  const target = outboxStore();
  if (!target) return;
  try {
    const wiped = await enforceExpiry({ store: target, now: () => new Date(), wipe: wipeOfflineData });
    if (wiped) {
      store = null;
      announceOutbox();
      return;
    }
    if (navigator.onLine) await markSynced(target, new Date());
  } catch {
    // Storage may be blocked (private browsing); offline saving is then unavailable and forms work online only.
  }
}

/** Phone copy of a list the person needs on site (owner decision 2), read when there is no signal. */
export async function keepSiteList(key: string, value: unknown) {
  const target = outboxStore();
  if (!target) return;
  try {
    await target.setMeta(`list:${key}`, { savedAt: new Date().toISOString(), value });
  } catch {
    // Not kept; the form still works online.
  }
}

export async function readSiteList<T>(key: string): Promise<{ savedAt: string; value: T } | null> {
  const target = outboxStore();
  if (!target) return null;
  try {
    const kept = (await target.getMeta(`list:${key}`)) as { savedAt: string; value: T } | undefined;
    return kept && typeof kept.savedAt === "string" ? kept : null;
  } catch {
    return null;
  }
}
