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
 * On page start: apply the 7-day wipe, then count a sync only on a real server answer. The Site page may be the copy
 * kept on the phone (spec 347 phase 6), so "online" alone proves nothing.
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
    if (navigator.onLine === false) return;
    const response = await fetch("/api/auth/session", { cache: "no-store" });
    const body = response.ok ? await response.json().catch(() => null) : null;
    if (body?.authenticated === true) await markSynced(target, new Date());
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

/** A current field drawing kept on this phone (owner decision 2): the file itself plus what is needed to show it. */
export type KeptDrawing = {
  shopDrawingId: string;
  fileVersionId: string;
  label: string;
  filename: string;
  size: number;
  savedAt: string;
};

const drawingIndexKey = (contractId: string) => `drawings:${contractId}`;
const drawingFileKey = (fileVersionId: string) => `drawing-file:${fileVersionId}`;

export async function keptDrawings(contractId: string): Promise<KeptDrawing[]> {
  const target = outboxStore();
  if (!target) return [];
  try {
    const list = await target.getMeta(drawingIndexKey(contractId));
    return Array.isArray(list) ? (list as KeptDrawing[]) : [];
  } catch {
    return [];
  }
}

export async function keptDrawingFile(fileVersionId: string): Promise<Blob | null> {
  const target = outboxStore();
  if (!target) return null;
  try {
    const file = await target.getMeta(drawingFileKey(fileVersionId));
    return file instanceof Blob ? file : null;
  } catch {
    return null;
  }
}

/**
 * Makes the phone's copy match the current field drawings: downloads new or changed files, drops ones no longer
 * current. Returns how many are kept, or null when the phone could not store them (storage full or blocked).
 */
export async function syncKeptDrawings(
  contractId: string,
  current: Array<{ shopDrawingId: string; fileVersionId: string; label: string }>,
  onProgress?: (done: number, total: number) => void,
): Promise<number | null> {
  const target = outboxStore();
  if (!target) return null;
  try {
    // Ask the browser not to clear these files when space runs low (best effort; some browsers ignore it).
    await navigator.storage?.persist?.().catch(() => false);
    const before = await keptDrawings(contractId);
    const kept: KeptDrawing[] = [];
    let done = 0;
    for (const drawing of current) {
      const existing = before.find((item) => item.fileVersionId === drawing.fileVersionId);
      if (existing && (await keptDrawingFile(drawing.fileVersionId))) {
        kept.push({ ...existing, label: drawing.label });
      } else {
        const response = await fetch(
          `/api/contracts/${encodeURIComponent(contractId)}/field-documents/${encodeURIComponent(drawing.shopDrawingId)}/content`,
          { cache: "no-store" },
        );
        if (!response.ok) return null;
        const blob = await response.blob();
        const disposition = response.headers.get("content-disposition") ?? "";
        const filename = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1] ?? "field-drawing";
        await target.setMeta(drawingFileKey(drawing.fileVersionId), blob);
        kept.push({
          shopDrawingId: drawing.shopDrawingId,
          fileVersionId: drawing.fileVersionId,
          label: drawing.label,
          filename: decodeURIComponent(filename),
          size: blob.size,
          savedAt: new Date().toISOString(),
        });
      }
      done += 1;
      onProgress?.(done, current.length);
    }
    await target.setMeta(drawingIndexKey(contractId), kept);
    // Superseded drawings leave the phone, so nobody works from an old revision.
    const keptIds = new Set(kept.map((item) => item.fileVersionId));
    for (const old of before)
      if (!keptIds.has(old.fileVersionId)) await target.setMeta(drawingFileKey(old.fileVersionId), null);
    announceOutbox();
    return kept.length;
  } catch {
    return null;
  }
}
