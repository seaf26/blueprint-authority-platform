import { inspectionOutboxItem, isOfflineError } from "../src/app/(main)/dashboard/site/site-inspection-offline.mjs";
import { memoryStore, runOutbox } from "../src/lib/offline/outbox.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const T0 = new Date("2026-12-09T08:00:00Z");

const base = {
  contractId: "c-1",
  inspectionId: "i-1",
  uploadKey: "up-1",
  photoFields: { workItemId: "w-1", drawingId: "d-1", drawingBusinessVersion: 3 },
  commandUrl: "/api/contracts/c-1/site-inspections/submit",
  command: { inspectionId: "i-1", commandId: "cmd-1", activity: "Slab rebar" },
  label: "C-101 · Grid B4",
  now: T0,
};

test("an offline inspection request repeats the online sends: photo, unsaved voice notes, then the request", async () => {
  const photo = new File(["jpeg"], "slab.jpg", { type: "image/jpeg" });
  const item = inspectionOutboxItem({
    ...base,
    photo,
    fileVersionId: null,
    voiceNotes: [
      { id: "note-saved", blob: new Blob(["a"], { type: "audio/webm" }), fileVersionId: "fv-old" },
      { id: "note-new", blob: new Blob(["b"], { type: "audio/mp4" }) },
    ],
  });
  assert.equal(item.id, "i-1", "the outbox item is the request's own id");
  assert.deepEqual(
    item.steps.map((step) => [step.url, step.idempotencyKey]),
    [
      ["/api/contracts/c-1/site-inspections/i-1/evidence", "up-1"],
      ["/api/contracts/c-1/site-voice-notes/inspection-request/i-1", "note-new"],
      ["/api/contracts/c-1/site-inspections/submit", null],
      ["/api/contracts/c-1/site-saved-on-site/inspection-request/i-1", null],
    ],
  );

  const store = memoryStore();
  await store.put(item);
  const calls = [];
  const answers = [
    json(201, { fileVersionId: "fv-photo" }),
    json(201, { fileVersionId: "fv-voice" }),
    json(201, { inspectionNumber: 7 }),
    json(201, { savedOnSiteAt: "x" }),
  ];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    return answers.shift();
  };
  const result = await runOutbox({ store, fetch, csrf: () => "tok", now: () => T0 });
  assert.equal(result.sent.length, 1);
  const sent = JSON.parse(calls[2].init.body);
  assert.deepEqual(sent.evidenceFileVersionIds, ["fv-photo"]);
  assert.equal(sent.commandId, "cmd-1", "the same command id as online, so a resend never files twice");
  assert.equal(calls[0].init.body.get("drawingBusinessVersion"), "3");
});

test("a photo that already uploaded online is not sent again; no photo and no file id is refused at once", () => {
  const item = inspectionOutboxItem({ ...base, photo: null, fileVersionId: "fv-done", voiceNotes: [] });
  assert.equal(item.steps.length, 2, "the request, then its saved-on-site time");
  assert.deepEqual(item.steps[0].json.evidenceFileVersionIds, ["fv-done"]);
  assert.throws(() => inspectionOutboxItem({ ...base, photo: null, fileVersionId: null, voiceNotes: [] }));
});

test("only a request that never reached the server counts as offline", () => {
  assert.equal(isOfflineError(new TypeError("Failed to fetch"), true), true);
  assert.equal(isOfflineError(new Error("bad json"), true), false);
  assert.equal(isOfflineError(new Error("anything"), false), true);
});

test("the form keeps its choices on the phone, saves to the outbox offline, and the Site page lists waiting work", async () => {
  const form = await source("app/(main)/dashboard/site/site-inspection-request-form.tsx");
  assert.match(form, /void keepSiteList\(listKey, body\)/);
  assert.match(form, /readSiteList<OptionsResponse>\(listKey\)/);
  assert.match(form, /if \(navigator\.onLine === false\) \{/);
  assert.match(form, /if \(isOfflineError\(error, navigator\.onLine\)\) await keepOnPhone\(\);/);
  assert.match(form, /body: JSON\.stringify\(\{ \.\.\.command, evidenceFileVersionIds: \[evidenceId\] \}\)/);
  const page = await source("app/(main)/dashboard/site/page.tsx");
  assert.match(page, /<SiteOutboxList locale=\{locale\} timeZone=\{timeZone\} \/>/);
  const layout = await source("app/(main)/dashboard/layout.tsx");
  assert.match(layout, /<OutboxSender \/>/);
  const copy = await source("app/(main)/dashboard/site/site-outbox-copy.ts");
  for (const key of ["keptOnPhone", "savedOnSite", "removeWarning", "wipeWarning"]) {
    assert.equal(copy.match(new RegExp(`\\n {4}${key}: `, "g"))?.length, 2, `${key} in English and Arabic`);
  }
});
