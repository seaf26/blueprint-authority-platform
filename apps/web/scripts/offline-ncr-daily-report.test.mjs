import {
  dailyReportOutboxItem,
  machineBreakdownFields,
  machineBreakdownOutboxItem,
  ncrRaiseOutboxItem,
  ncrResponseOutboxItem,
} from "../src/app/(main)/dashboard/site/site-offline-items.mjs";
import { memoryStore, runOutbox } from "../src/lib/offline/outbox.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const T0 = new Date("2026-12-09T08:00:00Z");

async function send(item, answers) {
  const store = memoryStore();
  await store.put(item);
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    return answers.shift();
  };
  const result = await runOutbox({ store, fetch, csrf: () => "tok", now: () => T0 });
  return { result, calls, store };
}

test("an offline NCR repeats the online sends: evidence with its command id as a form field, then the raise", async () => {
  const item = ncrRaiseOutboxItem({
    contractId: "c-1",
    ncrId: "n-1",
    uploadKey: "up-1",
    file: new File(["x"], "crack.jpg"),
    fileVersionId: null,
    command: { ncrId: "n-1", commandId: "cmd-1", discipline: "Structural", deadlineAt: "2026-12-12T10:00:00Z" },
    label: "Grid C3 · major",
    now: T0,
  });
  assert.equal(item.kind, "ncr-raise");
  const { result, calls } = await send(item, [json(201, { fileVersionId: "fv-1" }), json(201, {}), json(201, {})]);
  assert.equal(result.sent.length, 1);
  assert.equal(calls[0].url, "/api/contracts/c-1/site-ncrs/evidence");
  assert.equal(calls[0].init.body.get("commandId"), "up-1");
  assert.equal(calls[0].init.body.get("kind"), "ncr");
  assert.equal(calls[0].init.body.get("discipline"), "Structural");
  const raise = JSON.parse(calls[1].init.body);
  assert.deepEqual(raise.evidenceFileVersionIds, ["fv-1"]);
  assert.equal(raise.commandId, "cmd-1");
});

test("an offline NCR response carries the stable ids; an NCR changed meanwhile is kept as a draft", async () => {
  const ids = { responseId: "r-1", commandId: "cmd-2", uploadId: "up-2", fileVersionId: null };
  const item = ncrResponseOutboxItem({
    contractId: "c-1",
    ncrId: "n-1",
    ids,
    file: new File(["x"], "fixed.jpg"),
    command: {
      businessVersion: 2,
      responseBusinessVersion: 1,
      actionTaken: "Re-poured",
      completedAt: "2026-12-09T07:00:00Z",
    },
    label: "Grid C3",
    now: T0,
  });
  assert.equal(item.id, "r-1");
  const { result, calls, store } = await send(item, [
    json(201, { fileVersionId: "fv-2" }),
    json(409, { error: { code: "STALE", message: "The NCR changed." } }),
  ]);
  assert.equal(result.refused.length, 1);
  assert.equal(calls[0].init.body.get("recordId"), "r-1");
  const body = JSON.parse(calls[1].init.body);
  assert.equal(body.responseId, "r-1");
  assert.equal(body.commandId, "cmd-2");
  const [kept] = await store.all();
  assert.equal(kept.reason.httpStatus, 409);
});

test("an offline daily report sends photo, voice note, sheet, then the report; a first sheet save already done counts", async () => {
  const item = dailyReportOutboxItem({
    contractId: "c-1",
    reportId: "d-1",
    uploadKey: "up-3",
    photo: new File(["x"], "site.jpg"),
    photoFileVersionIds: [],
    voiceNotes: [{ id: "note-1", blob: new Blob(["a"], { type: "audio/webm" }) }],
    sheet: { recordVersion: 0, value: { manpower: [] } },
    command: { reportId: "d-1", commandId: "cmd-3", reportDate: "2026-12-09" },
    label: "2026-12-09",
    now: T0,
  });
  assert.deepEqual(
    item.steps.map((step) => [step.method, step.url]),
    [
      ["POST", "/api/contracts/c-1/daily-reports/d-1/photos"],
      ["POST", "/api/contracts/c-1/site-voice-notes/daily-report/d-1"],
      ["PUT", "/api/contracts/c-1/daily-reports/d-1/sheet"],
      ["POST", "/api/contracts/c-1/daily-reports/submit"],
      ["POST", "/api/contracts/c-1/site-saved-on-site/daily-report/d-1"],
    ],
  );
  const { result, calls } = await send(item, [
    json(201, { fileVersionId: "fv-p" }),
    json(201, { fileVersionId: "fv-v" }),
    json(409, { code: "STALE" }),
    json(201, {}),
    json(201, {}),
  ]);
  assert.equal(result.sent.length, 1, "409 on the first sheet save is this phone's own earlier save");
  assert.deepEqual(JSON.parse(calls[3].init.body).photoFileVersionIds, ["fv-p"]);
  assert.equal(calls[0].init.headers["Idempotency-Key"], "up-3");
});

test("a later sheet save that conflicts is not swallowed", () => {
  const item = dailyReportOutboxItem({
    contractId: "c-1",
    reportId: "d-2",
    uploadKey: "u",
    photo: null,
    photoFileVersionIds: [],
    voiceNotes: [],
    sheet: { recordVersion: 2, value: {} },
    command: {},
    label: "",
    now: T0,
  });
  assert.deepEqual(item.steps[0].acceptStatuses, []);
  assert.equal(item.steps.length, 3);
});

test("the NCR response keeps one set of ids per NCR version, and all three forms save to the phone offline", async () => {
  const ncr = await source("app/(main)/dashboard/site/site-ncr-workflow.tsx");
  assert.match(ncr, /const ids = responseIds\.current\.get\(idsKey\) \?\? \{/);
  assert.doesNotMatch(ncr, /const responseId = crypto\.randomUUID\(\);/, "no new ids on each click");
  assert.equal(ncr.match(/if \(isOfflineError\(error, navigator\.onLine\)\) await keepOnPhone\(\);/g)?.length, 2);
  const report = await source("app/(main)/dashboard/site/daily-progress-report-form.tsx");
  assert.match(report, /dailyReportOutboxItem\(\{/);
  assert.match(
    report,
    /if \(isOfflineError\(error, navigator\.onLine\)\) throw error;/,
    "a sheet save with no signal is kept",
  );
  const copy = await source("app/(main)/dashboard/site/site-outbox-copy.ts");
  for (const kind of ["ncr-raise", "ncr-response", "daily-report"]) {
    assert.equal(copy.match(new RegExp(`"${kind}": `, "g"))?.length, 2, `${kind} named in English and Arabic`);
  }
});

test("the saved-on-site time goes last and a refusal of it never turns sent work into a draft", async () => {
  const item = ncrRaiseOutboxItem({
    contractId: "c-1",
    ncrId: "n-9",
    uploadKey: "up-9",
    file: null,
    fileVersionId: "fv-9",
    command: { ncrId: "n-9", commandId: "cmd-9", discipline: "Structural" },
    label: "",
    now: T0,
  });
  const last = item.steps.at(-1);
  assert.equal(last.url, "/api/contracts/c-1/site-saved-on-site/ncr/n-9");
  assert.deepEqual(last.json, { savedOnSiteAt: "2026-12-09T08:00:00.000Z" });
  const { result } = await send(item, [json(201, {}), json(422, { status: "invalid" })]);
  assert.equal(result.sent.length, 1, "a phone clock far off must not undo the NCR that already arrived");
});

test("machine hours kept on the phone go just before the report, and only when there are some", () => {
  const base = {
    contractId: "c-1",
    reportId: "d-3",
    uploadKey: "u",
    photo: null,
    photoFileVersionIds: [],
    voiceNotes: [],
    sheet: null,
    command: {},
    label: "",
    now: T0,
  };
  const machines = [{ machineId: "m-1", workedHours: 8 }];
  const item = dailyReportOutboxItem({ ...base, machineHours: { recordVersion: 0, machines } });
  const at = item.steps.findIndex((step) => step.url.endsWith("/daily-reports/d-3/machine-hours"));
  assert.equal(item.steps[at].method, "PUT");
  assert.deepEqual(item.steps[at].json, { recordVersion: 0, machines });
  assert.deepEqual(item.steps[at].acceptStatuses, [409]);
  assert.match(item.steps[at + 1].url, /daily-reports\/submit$/);
  assert.ok(!dailyReportOutboxItem(base).steps.some((step) => step.url.includes("machine-hours")));
});

test("a stopped machine kept on the phone is sent once, with its own id and the time it was kept", () => {
  const report = {
    breakdownId: "44444444-4444-4444-8444-444444444444",
    machineId: "55555555-5555-4555-8555-555555555555",
    contractId: "66666666-6666-4666-8666-666666666666",
    note: "",
    photo: null,
    voice: new Blob(["v"], { type: "audio/mp4" }),
  };
  const now = new Date("2026-12-29T09:00:00.000Z");
  const item = machineBreakdownOutboxItem({ ...report, label: "Excavator EX-01", now });
  assert.equal(item.id, report.breakdownId);
  assert.equal(item.kind, "machine-breakdown");
  assert.equal(item.steps.length, 1);
  assert.equal(item.steps[0].url, "/api/company/equipment-breakdowns");
  const sent = Object.fromEntries(item.steps[0].form);
  assert.equal(sent.id, report.breakdownId);
  assert.equal(sent.saved_at, "2026-12-29T09:00:00.000Z");
  assert.equal(sent.voice.filename, "voice-note.mp4");
  assert.ok(!("photo" in sent));
  // Sent at once there is no saved time, and the manager's own report names no contract.
  const online = Object.fromEntries(machineBreakdownFields({ ...report, contractId: null }));
  assert.equal(online.saved_at, "");
  assert.equal(online.contract_id, "");
});
