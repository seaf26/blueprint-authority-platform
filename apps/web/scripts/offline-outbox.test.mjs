import {
  createItem,
  daysUntilWipe,
  enforceExpiry,
  markSynced,
  memoryStore,
  resolveRefs,
  runOutbox,
} from "../src/lib/offline/outbox.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const T0 = new Date("2026-12-09T08:00:00Z");
const clock = (date) => () => date;
const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** A fake server: answers in order, and records every request. */
function server(...answers) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetch, calls };
}

const inspection = (now = T0) =>
  createItem({
    id: "item-1",
    kind: "inspection-request",
    contractId: "c-1",
    label: "Level 3 slab",
    now,
    steps: [
      {
        url: "/api/contracts/c-1/site-inspections/i-1/evidence",
        form: [["file", { blob: new Blob(["jpeg"]), filename: "photo.jpg" }]],
        idempotencyKey: "upload-1",
      },
      {
        url: "/api/contracts/c-1/site-inspections/submit",
        json: { commandId: "cmd-1", inspectionId: "i-1", evidence: [{ $step: 0, $path: "data.fileVersionId" }] },
      },
    ],
  });

test("saved work is sent in order: the upload's file id goes into the command, keys and CSRF ride along", async () => {
  const store = memoryStore();
  await store.put(inspection());
  const { fetch, calls } = server(json(201, { data: { fileVersionId: "fv-9" } }), json(201, { data: { ok: true } }));
  const result = await runOutbox({ store, fetch, csrf: () => "tok", now: clock(T0) });

  assert.equal(result.sent.length, 1);
  assert.deepEqual(await store.all(), [], "sent work leaves the phone");
  assert.equal(calls[0].init.headers["Idempotency-Key"], "upload-1");
  assert.ok(calls[0].init.body instanceof FormData);
  assert.equal(calls[1].init.headers["X-CSRF-Token"], "tok");
  assert.deepEqual(JSON.parse(calls[1].init.body).evidence, ["fv-9"]);
  assert.equal(await store.getMeta("lastSyncAt"), T0.toISOString());
});

test("no signal: the item waits, keeps finished steps, and is retried later without re-uploading", async () => {
  const store = memoryStore();
  await store.put(inspection());
  const first = server(json(201, { data: { fileVersionId: "fv-9" } }), new TypeError("Failed to fetch"));
  const r1 = await runOutbox({ store, ...first, csrf: () => "tok", now: clock(T0) });
  assert.equal(r1.waiting.length, 1);
  const [kept] = await store.all();
  assert.equal(kept.status, "waiting");
  assert.equal(kept.steps[0].done, true);
  assert.ok(Date.parse(kept.nextAttemptAt) > T0.getTime(), "tries again later");

  // Not due yet: nothing is sent.
  const early = server();
  await runOutbox({ store, ...early, csrf: () => "tok", now: clock(T0) });
  assert.equal(early.calls.length, 0);

  const later = new Date(T0.getTime() + 60 * 60 * 1000);
  const second = server(json(201, { data: {} }));
  const r2 = await runOutbox({ store, ...second, csrf: () => "tok", now: clock(later) });
  assert.equal(r2.sent.length, 1);
  assert.equal(second.calls.length, 1, "only the command is sent again");
  assert.equal(second.calls[0].url, "/api/contracts/c-1/site-inspections/submit");
});

test("decision 3: access gone on arrival means refused, kept on the phone with the server's reason", async () => {
  const store = memoryStore();
  await store.put(inspection());
  const { fetch } = server(json(403, { error: { code: "FORBIDDEN", message: "No current site authority." } }));
  const result = await runOutbox({ store, fetch, csrf: () => "tok", now: clock(T0) });
  assert.equal(result.refused.length, 1);
  const [kept] = await store.all();
  assert.equal(kept.status, "refused");
  assert.deepEqual(kept.reason, {
    kind: "refused",
    httpStatus: 403,
    code: "FORBIDDEN",
    message: "No current site authority.",
  });

  // A refused draft is not resent on its own.
  const again = server();
  await runOutbox({ store, ...again, csrf: () => "tok", now: clock(new Date(T0.getTime() + 86400000)) });
  assert.equal(again.calls.length, 0);
});

test("an expired sign-in stops the round; the work waits for the person to sign in again", async () => {
  const store = memoryStore();
  await store.put(inspection());
  await store.put({ ...inspection(new Date(T0.getTime() + 1000)), id: "item-2" });
  const { fetch, calls } = server(json(401, { status: "unauthenticated" }));
  const result = await runOutbox({ store, fetch, csrf: () => "tok", now: clock(new Date(T0.getTime() + 5000)) });
  assert.equal(result.needsSignIn, true);
  assert.equal(calls.length, 1, "nothing else is tried");
  const statuses = (await store.all()).map((item) => item.status).sort();
  assert.deepEqual(statuses, ["needs-sign-in", "waiting"]);
});

test("decision 2: the phone is wiped after 7 days without reaching the server, not before", async () => {
  const store = memoryStore();
  let wiped = false;
  const wipe = async () => {
    wiped = true;
    await store.clear();
  };
  assert.equal(await enforceExpiry({ store, now: clock(T0), wipe }), false, "never synced: left alone");
  await markSynced(store, T0);
  assert.equal(await daysUntilWipe({ store, now: clock(new Date(T0.getTime() + 2 * 86400000)) }), 5);
  assert.equal(await enforceExpiry({ store, now: clock(new Date(T0.getTime() + 7 * 86400000)), wipe }), false);
  assert.equal(wiped, false);
  assert.equal(await enforceExpiry({ store, now: clock(new Date(T0.getTime() + 7 * 86400000 + 1)), wipe }), true);
  assert.equal(wiped, true);
});

test("items are checked when saved, and references to unsent steps fail loudly", () => {
  assert.throws(() => createItem({ id: "x", kind: "k", now: T0, steps: [] }));
  assert.throws(() =>
    createItem({ id: "x", kind: "k", now: T0, steps: [{ url: "https://evil.example/api", json: {} }] }),
  );
  assert.throws(() => resolveRefs({ $step: 0, $path: "a" }, [{ done: false, answer: null }]));
  assert.deepEqual(resolveRefs({ a: [{ $step: 0, $path: "x.y" }] }, [{ done: true, answer: { x: { y: 5 } } }]), {
    a: [5],
  });
});

test("signing out wipes the phone's offline data before leaving", async () => {
  const button = await source("app/(main)/dashboard/account/_components/logout-button.tsx");
  assert.match(button, /await wipeOfflineData\(\);\n\s+window\.location\.assign\("\/auth\/v2\/login"\)/);
  const worker = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
  assert.match(
    worker,
    /const NEVER_CACHE_PREFIXES = \["\/api\/", "\/dashboard", "\/auth\/"\];/,
    "pages and API answers are still never cached",
  );
});
