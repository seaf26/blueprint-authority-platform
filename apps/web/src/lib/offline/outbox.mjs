/**
 * Offline outbox for site staff (spec 347, owner decisions 9 Dec 2026).
 *
 * An item is one piece of site work saved on the phone: its steps (file uploads first, then the command) are sent in
 * order when there is signal. Every step keeps the idempotency key it was given when saved, so a resend after a lost
 * answer never files twice. The phone's clock is only recorded as "saved on site at"; it never decides access or a
 * deadline: the server does, when the item arrives.
 *
 * Framework-free so it runs in the browser and in node tests. The store, fetch, CSRF token and clock are passed in.
 */

export const OFFLINE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_RETRY_MS = 30 * 1000;
const MAX_RETRY_MS = 30 * 60 * 1000;
/** Server answers that mean "this will not be accepted as it is": kept as a draft with the reason (decision 3). */
const REFUSED = new Set([400, 403, 404, 409, 410, 412, 422]);

/** A new item, ready to keep on the phone. Steps get `done: false` and no answer yet. */
export function createItem({ id, kind, contractId, label, steps, now }) {
  if (typeof id !== "string" || id.length === 0) throw new TypeError("item id is required");
  if (!Array.isArray(steps) || steps.length === 0) throw new TypeError("an item needs at least one step");
  steps.forEach((step, index) => {
    if (typeof step.url !== "string" || !step.url.startsWith("/api/"))
      throw new TypeError(`step ${index}: same-origin /api/ url required`);
    if ((step.json === undefined) === (step.form === undefined))
      throw new TypeError(`step ${index}: give json or form`);
  });
  return {
    id,
    kind,
    contractId: contractId ?? null,
    label: label ?? "",
    savedAt: now.toISOString(),
    status: "waiting",
    attempts: 0,
    nextAttemptAt: now.toISOString(),
    reason: null,
    steps: steps.map((step) => ({
      url: step.url,
      method: step.method ?? "POST",
      headers: step.headers ?? {},
      json: step.json,
      form: step.form,
      idempotencyKey: step.idempotencyKey ?? null,
      // Answers that also mean "already done" for this step (e.g. 409 on a first save the phone made earlier).
      acceptStatuses: step.acceptStatuses ?? [],
      done: false,
      answer: null,
    })),
  };
}

/** Replaces `{ $step: n, $path: "data.fileVersionId" }` with that value from an earlier step's answer. */
export function resolveRefs(value, steps) {
  if (Array.isArray(value)) return value.map((entry) => resolveRefs(entry, steps));
  if (value === null || typeof value !== "object" || isBinary(value)) return value;
  if (typeof value.$step === "number" && typeof value.$path === "string") {
    const source = steps[value.$step];
    if (!source?.done) throw new Error(`step ${value.$step} has not been sent`);
    const found = value.$path.split(".").reduce((node, key) => (node == null ? undefined : node[key]), source.answer);
    if (found === undefined) throw new Error(`step ${value.$step} answer has no ${value.$path}`);
    return found;
  }
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, resolveRefs(entry, steps)]));
}

function isBinary(value) {
  return typeof Blob !== "undefined" && value instanceof Blob;
}

function requestBody(step, steps) {
  if (step.json !== undefined) return { body: JSON.stringify(resolveRefs(step.json, steps)), type: "application/json" };
  const form = new FormData();
  for (const [name, raw] of step.form) {
    const value = resolveRefs(raw, steps);
    if (value && typeof value === "object" && isBinary(value.blob))
      form.append(name, value.blob, value.filename ?? "file");
    else form.append(name, String(value));
  }
  return { body: form, type: null };
}

async function readAnswer(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function retryDelay(attempts) {
  return Math.min(FIRST_RETRY_MS * 2 ** Math.max(attempts - 1, 0), MAX_RETRY_MS);
}

/**
 * Sends the item's unsent steps in order. Returns the updated item (never throws for network or server answers):
 * status "sent", "waiting" (try later), "needs-sign-in" (401) or "refused" (kept as a draft with the reason).
 */
export async function sendItem(item, { fetch, csrf, now }) {
  const next = { ...item, steps: item.steps.map((step) => ({ ...step })), attempts: item.attempts + 1, reason: null };
  for (const step of next.steps) {
    if (step.done) continue;
    let prepared;
    try {
      prepared = requestBody(step, next.steps);
    } catch {
      // An earlier answer lacked what this step needs (e.g. no file id): retrying cannot help, so keep it as a draft.
      return {
        ...next,
        status: "refused",
        reason: { kind: "refused", httpStatus: 0, code: "UNEXPECTED_ANSWER", message: null },
      };
    }
    let response;
    try {
      const { body, type } = prepared;
      const headers = { Accept: "application/json", ...step.headers };
      if (type) headers["Content-Type"] = type;
      const token = csrf();
      if (token) headers["X-CSRF-Token"] = token;
      if (step.idempotencyKey) headers["Idempotency-Key"] = step.idempotencyKey;
      response = await fetch(step.url, { method: step.method, credentials: "same-origin", headers, body });
    } catch {
      return wait(next, now, { kind: "offline" });
    }
    const answer = await readAnswer(response);
    if (response.ok || (step.acceptStatuses ?? []).includes(response.status)) {
      step.done = true;
      step.answer = answer;
      continue;
    }
    if (response.status === 401)
      return { ...next, status: "needs-sign-in", reason: { kind: "sign-in", httpStatus: 401 } };
    if (REFUSED.has(response.status)) {
      const error = answer && typeof answer === "object" ? (answer.error ?? answer) : null;
      return {
        ...next,
        status: "refused",
        reason: {
          kind: "refused",
          httpStatus: response.status,
          code: typeof error?.code === "string" ? error.code : typeof error?.status === "string" ? error.status : null,
          message: typeof error?.message === "string" ? error.message : null,
        },
      };
    }
    return wait(next, now, { kind: "server", httpStatus: response.status });
  }
  return { ...next, status: "sent", sentAt: now().toISOString() };
}

function wait(item, now, reason) {
  return {
    ...item,
    status: "waiting",
    reason,
    nextAttemptAt: new Date(now().getTime() + retryDelay(item.attempts)).toISOString(),
  };
}

/**
 * One sending round: every waiting item that is due, oldest first. Sent items leave the phone. A 401 stops the round
 * (the person must sign in again; the rest wait). Any server answer counts as "synced" for the 7-day rule.
 */
export async function runOutbox({ store, fetch, csrf, now }) {
  const result = { sent: [], refused: [], waiting: [], needsSignIn: false };
  const items = (await store.all()).sort((a, b) => a.savedAt.localeCompare(b.savedAt));
  let reachedServer = false;
  for (const item of items) {
    if (result.needsSignIn) break;
    const due =
      (item.status === "waiting" || item.status === "needs-sign-in") &&
      Date.parse(item.nextAttemptAt) <= now().getTime();
    if (!due) {
      if (item.status === "refused") result.refused.push(item);
      else result.waiting.push(item);
      continue;
    }
    const updated = await sendItem(item, { fetch, csrf, now });
    if (updated.status !== "waiting" || updated.reason?.kind === "server") reachedServer = true;
    if (updated.status === "sent") {
      await store.delete(item.id);
      result.sent.push(updated);
      continue;
    }
    await store.put(updated);
    if (updated.status === "needs-sign-in") result.needsSignIn = true;
    else if (updated.status === "refused") result.refused.push(updated);
    else result.waiting.push(updated);
  }
  if (reachedServer) await markSynced(store, now());
  return result;
}

/** Records that the phone reached the server now (also called after any page load that came from the server). */
export async function markSynced(store, at) {
  await store.setMeta("lastSyncAt", at.toISOString());
}

/**
 * Owner decision 2: when the phone has not reached the server for 7 days, everything kept on it is wiped.
 * Returns true when it wiped. A phone that never synced (nothing stored yet) is left alone.
 */
export async function enforceExpiry({ store, now, wipe }) {
  const last = await store.getMeta("lastSyncAt");
  if (typeof last !== "string") return false;
  if (now().getTime() - Date.parse(last) <= OFFLINE_DAYS * DAY_MS) return false;
  await wipe();
  return true;
}

/** Days left before the 7-day wipe, for a warning on screen; null when nothing has synced yet. */
export async function daysUntilWipe({ store, now }) {
  const last = await store.getMeta("lastSyncAt");
  if (typeof last !== "string") return null;
  return Math.max(0, Math.ceil((Date.parse(last) + OFFLINE_DAYS * DAY_MS - now().getTime()) / DAY_MS));
}

/** A store kept in memory, for tests and for browsers with no IndexedDB (nothing then survives a reload). */
export function memoryStore() {
  const items = new Map();
  const meta = new Map();
  return {
    all: async () => [...items.values()].map((item) => structuredClone(item)),
    put: async (item) => void items.set(item.id, structuredClone(item)),
    delete: async (id) => void items.delete(id),
    getMeta: async (key) => meta.get(key),
    setMeta: async (key, value) => void meta.set(key, value),
    clear: async () => {
      items.clear();
      meta.clear();
    },
  };
}
