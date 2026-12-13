/**
 * "Ask your project" chat kept on this device (owner request 13 Dec 2026: the chat must not disappear). One chat per
 * account and project, in this browser only; it ends when the person presses "Start over" or signs out, and a chat older
 * than 30 days is dropped. Nothing is kept on the server.
 */

export const ASK_PREFIX = "ba-ask:";
const MAX_TURNS = 60;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function askKey(accountId: string, projectId: string): string {
  return `${ASK_PREFIX}${accountId}:${projectId}`;
}

export function readKeptChat<T>(key: string, isTurn: (value: unknown) => value is T): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const value = JSON.parse(raw) as { savedAt?: unknown; turns?: unknown };
    if (typeof value.savedAt !== "number" || Date.now() - value.savedAt > MAX_AGE_MS || !Array.isArray(value.turns)) {
      window.localStorage.removeItem(key);
      return [];
    }
    return value.turns.filter(isTurn).slice(-MAX_TURNS);
  } catch {
    return [];
  }
}

export function writeKeptChat(key: string, turns: readonly unknown[]): void {
  try {
    if (turns.length === 0) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), turns: turns.slice(-MAX_TURNS) }));
  } catch {
    // Full or blocked storage: the chat still works, it just is not kept.
  }
}

/** Signing out clears every kept chat on this device, for every account. */
export function clearKeptAskChats(): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(ASK_PREFIX)) keys.push(key);
    }
    for (const key of keys) window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}
