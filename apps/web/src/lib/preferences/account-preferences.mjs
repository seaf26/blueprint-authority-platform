// Owner decision 2026-12-08: each person's dashboard look is saved to their account and follows them to any device.
// The device cookies stay as a fast local copy so pages open in the right look without waiting for the API.

export const DISPLAY_PREFERENCE_KEYS = Object.freeze([
  "theme_mode",
  "theme_preset",
  "font",
  "corner_style",
  "sidebar_tone",
  "content_layout",
  "navbar_style",
  "sidebar_variant",
  "sidebar_collapsible",
]);

/** Cookie naming the account whose look this device currently holds. */
export const LOOK_OWNER_COOKIE = "ba_look_owner";

const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** True for a non-empty object of known keys with short slug values (the API's own rule). */
export function isDisplayPreferenceChanges(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return (
    entries.length > 0 &&
    entries.every(([key, item]) => DISPLAY_PREFERENCE_KEYS.includes(key) && typeof item === "string" && SLUG.test(item))
  );
}

/** The saved look as the API returns it, or null when the answer is not what the API promises. */
export function parseAccountDisplayPreferences(data) {
  if (!data || typeof data !== "object") return null;
  if (typeof data.saved !== "boolean") return null;
  if (!Number.isSafeInteger(data.record_version) || data.record_version < 0) return null;
  const raw = data.preferences;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const preferences = {};
  for (const key of DISPLAY_PREFERENCE_KEYS) {
    if (typeof raw[key] === "string" && SLUG.test(raw[key])) preferences[key] = raw[key];
  }
  return { saved: data.saved, version: data.record_version, preferences };
}

/**
 * What to do when the dashboard opens.
 * - "apply": the account has a saved look; show it on this device.
 * - "upload": nothing saved yet and the device look is this person's own (or from before accounts kept it); keep it.
 * - "reset": nothing saved yet and the device look belongs to someone else who signed in here; start from defaults.
 */
export function initialSyncPlan(account, ownerOnDevice, accountId) {
  if (account?.saved) return "apply";
  if (ownerOnDevice && ownerOnDevice !== accountId) return "reset";
  return "upload";
}

/** Keys whose value differs between two preference sets. */
export function changedPreferences(before, after) {
  const changes = {};
  for (const key of DISPLAY_PREFERENCE_KEYS) {
    if (typeof after[key] === "string" && after[key] !== before[key]) changes[key] = after[key];
  }
  return changes;
}
