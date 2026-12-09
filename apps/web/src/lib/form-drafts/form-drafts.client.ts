"use client";

import { DRAFT_PREFIX, expiredDraftKeys, type ListedDraft, listDrafts } from "./form-drafts.mjs";

/** Every draft entry on this device as [key, raw]. Storage that cannot be read gives an empty list. */
export function draftEntries(): [string, string][] {
  const entries: [string, string][] = [];
  try {
    const storage = window.localStorage;
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key?.startsWith(DRAFT_PREFIX)) continue;
      const raw = storage.getItem(key);
      if (raw !== null) entries.push([key, raw]);
    }
  } catch {
    return [];
  }
  return entries;
}

export function readDraftRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeDraft(key: string, raw: string | null) {
  try {
    if (raw === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, raw);
  } catch {
    // Full or blocked storage: the form still works, it just is not kept.
  }
  window.dispatchEvent(new Event("ba-drafts-changed"));
}

/** This account's drafts, newest first; drops expired drafts on the way. */
export function myDrafts(accountId: string, now = Date.now()): ListedDraft[] {
  const entries = draftEntries();
  for (const key of expiredDraftKeys(entries, now)) writeDraft(key, null);
  return listDrafts(entries, accountId, now);
}

/** Signing out clears every kept draft on this device, for every account. */
export function clearAllDrafts() {
  for (const [key] of draftEntries()) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
}
