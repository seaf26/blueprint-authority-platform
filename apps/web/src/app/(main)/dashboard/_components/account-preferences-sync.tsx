"use client";

import { useEffect } from "react";

import { getClientCookie, setClientCookie } from "@/lib/cookie.client";
import { csrfToken } from "@/lib/onboarding-client";
import {
  type AccountDisplayPreferences,
  changedPreferences,
  DISPLAY_PREFERENCE_KEYS,
  type DisplayPreferenceValues,
  initialSyncPlan,
  LOOK_OWNER_COOKIE,
} from "@/lib/preferences/account-preferences.mjs";
import { type PreferenceKey, parsePreference } from "@/lib/preferences/preferences-config";
import { usePreferencesStoreApi } from "@/stores/preferences/preferences-provider";
import type { PreferencesState } from "@/stores/preferences/preferences-store";

const SAVE_DELAY_MS = 600;

function snapshot(state: PreferencesState): Record<string, string> {
  return Object.fromEntries(DISPLAY_PREFERENCE_KEYS.map((key) => [key, state.values[key as PreferenceKey]]));
}

async function saveToAccount(changes: DisplayPreferenceValues): Promise<boolean> {
  const token = csrfToken();
  if (!token) return false;
  try {
    const response = await fetch("/api/account/display-preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": token },
      body: JSON.stringify({ preferences: changes }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Keeps the person's dashboard look in their account (owner decision 2026-12-08), so it follows them to any device.
 * Renders nothing. When the account cannot be reached, the look still works from this device's cookies.
 */
export function AccountPreferencesSync({
  accountId,
  initial,
}: {
  accountId: string;
  initial: AccountDisplayPreferences | null;
}) {
  const store = usePreferencesStoreApi();

  useEffect(() => {
    let lastSaved: Record<string, string> = {};
    let pending: DisplayPreferenceValues = {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribe: (() => void) | undefined;

    const flush = () => {
      timer = undefined;
      const changes = pending;
      pending = {};
      if (Object.keys(changes).length === 0) return;
      void saveToAccount(changes).then((ok) => {
        if (ok) lastSaved = { ...lastSaved, ...(changes as Record<string, string>) };
      });
    };

    const start = () => {
      // The account could not be read: leave this device's look alone and do not save over the account.
      if (!initial) return;
      const plan = initialSyncPlan(initial, getClientCookie(LOOK_OWNER_COOKIE), accountId);
      const { setPreference, resetPreferences } = store.getState();

      if (plan === "apply") {
        for (const key of DISPLAY_PREFERENCE_KEYS) {
          const saved = initial.preferences[key];
          if (saved === undefined) continue;
          const value = parsePreference(key as PreferenceKey, saved);
          if (store.getState().values[key as PreferenceKey] !== value) setPreference(key as PreferenceKey, value);
        }
        lastSaved = snapshot(store.getState());
      } else if (plan === "reset") {
        resetPreferences();
        lastSaved = snapshot(store.getState());
      } else {
        // First time for this account: keep the look already chosen on this device.
        lastSaved = {};
        pending = snapshot(store.getState());
        flush();
        lastSaved = snapshot(store.getState());
      }
      setClientCookie(LOOK_OWNER_COOKIE, accountId, 365);

      unsubscribe = store.subscribe((state) => {
        const changes = changedPreferences({ ...lastSaved, ...(pending as Record<string, string>) }, snapshot(state));
        if (Object.keys(changes).length === 0) return;
        pending = { ...pending, ...changes };
        if (timer) clearTimeout(timer);
        timer = setTimeout(flush, SAVE_DELAY_MS);
      });
    };

    // Wait until the store has read this device's look, so it is not mistaken for a change.
    if (store.getState().isSynced) {
      start();
    } else {
      const stopWaiting = store.subscribe((state) => {
        if (!state.isSynced) return;
        stopWaiting();
        start();
      });
      unsubscribe = stopWaiting;
    }

    return () => {
      unsubscribe?.();
      if (timer) {
        clearTimeout(timer);
        flush();
      }
    };
  }, [store, accountId, initial]);

  return null;
}
