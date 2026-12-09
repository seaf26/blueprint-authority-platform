// Drafts of half-filled forms, kept on this device so leaving a page never loses what was typed (owner request 9 Dec 2026).
// Pure helpers only: the browser part lives in the dashboard's FormDraftKeeper. Rules:
// - a draft belongs to one account and one page; another person signing in on the same device never sees it;
// - passwords, sign-in codes, card or bank details and files are never kept;
// - drafts older than seven days are dropped; signing out clears them all.

export const DRAFT_PREFIX = "ba-draft:v1:";
export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_VALUE_LENGTH = 20_000;
const MAX_FIELDS = 200;

const SKIPPED_TYPES = new Set(["password", "hidden", "file", "submit", "button", "reset", "image"]);
const SENSITIVE =
  /pass(word|code)?|pwd|otp|one[-_ ]?time|verification|sign[-_ ]?in[-_ ]?code|\bcode\b|token|secret|cvv|cvc|card|iban|swift|routing|account[-_ ]?number|bank/i;
const SENSITIVE_AUTOCOMPLETE = /password|one-time-code|cc-|transaction/i;

/** True for a field whose value must never be written to the device. */
export function isSensitiveField(field) {
  const type = String(field?.type ?? "").toLowerCase();
  if (SKIPPED_TYPES.has(type)) return true;
  const autocomplete = String(field?.autocomplete ?? "");
  if (autocomplete && SENSITIVE_AUTOCOMPLETE.test(autocomplete)) return true;
  return [field?.name, field?.id].some((text) => typeof text === "string" && text !== "" && SENSITIVE.test(text));
}

/** Storage key: one account, one page (path and query), one form on it. */
export function draftKey(accountId, path, formKey) {
  return `${DRAFT_PREFIX}${accountId}:${path}#${formKey}`;
}

function isFieldValue(field) {
  return (
    field !== null &&
    typeof field === "object" &&
    typeof field.k === "string" &&
    (typeof field.v === "string" || typeof field.v === "boolean")
  );
}

/** Reads a stored draft. Anything malformed, from another account, or older than seven days is treated as absent. */
export function parseDraft(raw, accountId, now) {
  if (typeof raw !== "string") return null;
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (value === null || typeof value !== "object" || value.v !== 1) return null;
  if (value.account !== accountId || typeof value.path !== "string" || typeof value.form !== "string") return null;
  if (typeof value.savedAt !== "number" || !Number.isFinite(value.savedAt)) return null;
  if (now - value.savedAt > DRAFT_MAX_AGE_MS || value.savedAt - now > 60_000) return null;
  if (!Array.isArray(value.fields) || !value.fields.every(isFieldValue)) return null;
  return {
    account: value.account,
    path: value.path,
    form: value.form,
    title: typeof value.title === "string" ? value.title.slice(0, 200) : "",
    savedAt: value.savedAt,
    fields: value.fields,
    total: typeof value.total === "number" ? value.total : value.fields.length,
  };
}

/**
 * A field counts as filled when the person changed it from what the form first showed (`c`), or, for drafts without
 * that mark, when it holds text or is ticked.
 */
export function filledCount(fields) {
  return (fields ?? []).filter((field) => {
    if (typeof field.c === "boolean") return field.c;
    return typeof field.v === "boolean" ? field.v : field.v.trim() !== "";
  }).length;
}

/** Builds the stored text, or null when nothing worth keeping was typed (so the old draft is removed instead). */
export function serializeDraft({ accountId, path, formKey, title, fields, total, now }) {
  const kept = (fields ?? [])
    .filter(isFieldValue)
    .slice(0, MAX_FIELDS)
    .map((field) => ({
      k: field.k,
      v: typeof field.v === "string" ? field.v.slice(0, MAX_VALUE_LENGTH) : field.v,
      ...(typeof field.c === "boolean" ? { c: field.c } : {}),
    }));
  if (filledCount(kept) === 0) return null;
  return JSON.stringify({
    v: 1,
    account: accountId,
    path,
    form: formKey,
    title: String(title ?? "").slice(0, 200),
    savedAt: now,
    fields: kept,
    total: typeof total === "number" ? total : kept.length,
  });
}

/** True when the form already shows exactly what the draft holds, so there is nothing to offer back. */
export function sameAsForm(draftFields, currentFields) {
  const current = new Map((currentFields ?? []).map((field) => [field.k, field.v]));
  return (draftFields ?? []).every((field) => {
    const now = current.get(field.k);
    if (typeof field.v === "boolean") return (now ?? false) === field.v;
    return (now ?? "") === field.v;
  });
}

/** This account's drafts from a list of [key, raw] storage entries, newest first. */
export function listDrafts(entries, accountId, now) {
  const prefix = `${DRAFT_PREFIX}${accountId}:`;
  return (entries ?? [])
    .filter(([key]) => typeof key === "string" && key.startsWith(prefix))
    .map(([key, raw]) => {
      const draft = parseDraft(raw, accountId, now);
      return draft ? { key, ...draft, filled: filledCount(draft.fields) } : null;
    })
    .filter((draft) => draft !== null && draft.filled > 0)
    .sort((a, b) => b.savedAt - a.savedAt);
}

/** Keys to delete: every draft that is unreadable or older than seven days, for any account. */
export function expiredDraftKeys(entries, now) {
  return (entries ?? [])
    .filter(([key]) => typeof key === "string" && key.startsWith(DRAFT_PREFIX))
    .filter(([, raw]) => {
      try {
        const value = JSON.parse(raw);
        return typeof value?.savedAt !== "number" || now - value.savedAt > DRAFT_MAX_AGE_MS;
      } catch {
        return true;
      }
    })
    .map(([key]) => key);
}
