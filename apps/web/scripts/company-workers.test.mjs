import {
  bothNames,
  mergeSheets,
  nobodyCame,
  reportFill,
  sheetEntries,
  stampSheet,
  tradeTotals,
  waitingSheet,
} from "../src/lib/company/worker-sheet.mjs";
import { bellHref, bellTitle } from "../src/lib/notifications/bell-copy.ts";
import { createItem } from "../src/lib/offline/outbox.mjs";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../src/", import.meta.url));
const source = (path) => readFile(join(root, path), "utf8");

async function files(folder) {
  const entries = await readdir(join(root, folder), { recursive: true, withFileTypes: true });
  return Promise.all(
    entries.filter((entry) => entry.isFile()).map((entry) => readFile(join(entry.parentPath, entry.name), "utf8")),
  );
}

const sheet = {
  workers: [
    { id: "w1", name: "Hassan Ali", tradeId: "t1", recordVersion: 2 },
    { id: "w2", name: "Sayed Omar", tradeId: "t1", recordVersion: 0 },
  ],
  counts: [{ subcontractorId: "s1", tradeId: "t2", headcount: 4, recordVersion: 3 }],
};
const url = "/api/company/workers/places/p/days/2026-12-29/ticks";
const item = (id, savedAt, json, more = {}) => ({
  ...createItem({
    id,
    kind: "workers",
    contractId: null,
    label: "29 Dec 2026",
    now: new Date(savedAt),
    steps: [{ url, method: "PUT", json }],
  }),
  ...more,
});

test("spec 373: a save holds ids, ticks, numbers and the version on screen, never a name", () => {
  const entries = sheetEntries(sheet, {
    ticks: { w1: false, w2: true, gone: true },
    counts: [
      { subcontractorId: "s1", tradeId: "t2", headcount: 6 },
      { subcontractorId: "s2", tradeId: "t1", headcount: 3 },
    ],
  });
  assert.deepEqual(entries, {
    ticks: [
      { workerId: "w1", came: false, savedOnPhoneAt: null, recordVersion: 2 },
      { workerId: "w2", came: true, savedOnPhoneAt: null, recordVersion: 0 },
    ],
    counts: [
      { subcontractorId: "s1", tradeId: "t2", headcount: 6, savedOnPhoneAt: null, recordVersion: 3 },
      { subcontractorId: "s2", tradeId: "t1", headcount: 3, savedOnPhoneAt: null, recordVersion: 0 },
    ],
  });
  assert.doesNotMatch(JSON.stringify(entries), /Hassan|Sayed/);
  assert.deepEqual(
    nobodyCame(sheet).ticks.map(({ came }) => came),
    [false, false],
  );
});

test("spec 373: without signal a later save replaces the same worker or line, and the rest keeps its time", () => {
  const first = stampSheet(
    sheetEntries(sheet, { ticks: { w1: true, w2: true }, counts: [] }),
    new Date("2026-12-29T06:00:00Z"),
  );
  const second = stampSheet(
    mergeSheets(
      first,
      sheetEntries(sheet, { ticks: { w2: false }, counts: [{ subcontractorId: "s1", tradeId: "t2", headcount: 9 }] }),
    ),
    new Date("2026-12-29T07:00:00Z"),
  );
  assert.deepEqual(
    second.ticks.map(({ workerId, came, savedOnPhoneAt }) => [workerId, came, savedOnPhoneAt.slice(11, 16)]),
    [
      ["w1", true, "06:00"],
      ["w2", false, "07:00"],
    ],
  );
  assert.equal(second.counts[0].headcount, 9);

  const waiting = waitingSheet(
    [
      item("b", "2026-12-29T07:00:00Z", { ticks: [second.ticks[1]], counts: [] }),
      item("a", "2026-12-29T06:00:00Z", first),
      item(
        "c",
        "2026-12-29T08:00:00Z",
        { ticks: [{ ...first.ticks[0], came: false }], counts: [] },
        { status: "refused" },
      ),
    ],
    url,
  );
  assert.deepEqual(
    waiting.ticks.map(({ workerId, came }) => [workerId, came]),
    [
      ["w1", true],
      ["w2", false],
    ],
  );
  assert.deepEqual(waitingSheet([item("a", "2026-12-29T06:00:00Z", first)], `${url}/other`), { ticks: [], counts: [] });
});

test("spec 373: people by trade add the company's own workers and subcontractors' numbers", () => {
  assert.deepEqual(
    tradeTotals(
      [{ id: "t1" }, { id: "t2" }, { id: "t3" }],
      ["t1", "t1"],
      [
        { subcontractorId: "s1", tradeId: "t2", headcount: 4 },
        { subcontractorId: "s2", tradeId: "t1", headcount: 1 },
        { subcontractorId: "s2", tradeId: "t3", headcount: 0 },
      ],
    ),
    [
      { tradeId: "t1", own: 2, subcontractors: 1 },
      { tradeId: "t2", own: 0, subcontractors: 4 },
    ],
  );
});

test("spec 373: the daily report takes an approved count into empty boxes only", () => {
  const headcount = {
    day: "2026-12-29",
    state: "approved",
    total: 7,
    trades: [
      { nameEn: "Carpenter", nameAr: "نجار مسلح", count: 5 },
      { nameEn: null, nameAr: "عامل", count: 2 },
    ],
  };
  const workers = [
    { trade: "Carpenter | نجار مسلح", count: 5, notes: null },
    { trade: "عامل", count: 2, notes: null },
  ];
  const blank = { labourCount: "", workers: [{ trade: null, count: null, notes: null }] };
  assert.equal(bothNames(headcount.trades[0]), "Carpenter | نجار مسلح");
  assert.deepEqual(reportFill(headcount, blank), { labourCount: "7", workers });
  assert.deepEqual(reportFill(headcount, { ...blank, labourCount: "12" }), { workers });
  const typed = { labourCount: "12", workers: [{ trade: "Mason", count: 3, notes: null }] };
  assert.equal(reportFill(headcount, typed), null);
  assert.deepEqual(reportFill(headcount, typed, true), { labourCount: "7", workers });
  assert.equal(reportFill(headcount, { labourCount: "7", workers }, true), null, "nothing left to offer");
  assert.equal(reportFill({ ...headcount, state: "waiting", total: null, trades: [] }, blank, true), null);
  assert.equal(reportFill(null, blank), null);
});

test("spec 373: a bell line opens only the workers pages and names no worker", () => {
  const place = "11111111-1111-4111-8111-111111111111";
  const line = (code, targetPath) => ({
    id: place,
    kind: "workers",
    code,
    projectId: null,
    projectLabel: "Nile Tower – برج النيل",
    day: "2026-12-28",
    targetPath,
    readAt: null,
    occurredAt: "2026-12-29T06:00:00Z",
  });
  const day = `/dashboard/company/workers?place=${place}&day=2026-12-28`;
  assert.equal(bellHref(line("workers-to-approve", day)), day);
  assert.equal(
    bellHref(line("workers-rate-waiting", "/dashboard/company/workers/rates")),
    "/dashboard/company/workers/rates",
  );
  for (const wrong of [`${day}&x=1`, "/dashboard/company/people", "https://example.test/", `${day}/..`])
    assert.equal(bellHref(line("workers-to-approve", wrong)), null, wrong);
  assert.equal(
    bellTitle(line("workers-to-approve", day), "en"),
    "Nile Tower: daily workers of 28 Dec 2026 wait for your approval.",
  );
  assert.match(bellTitle(line("workers-two-sites", day), "ar"), /^برج النيل: /);
});

test("spec 373: the pages say that wages are not paid here, and nothing is exported or kept on the phone", async () => {
  const pages = await files("app/(main)/dashboard/company/workers");
  const all = pages.join("\n");
  assert.match(await source("app/(main)/dashboard/company/workers/page-parts.tsx"), /copy\.notPaidHere/);
  assert.doesNotMatch(all, /localStorage|sessionStorage|indexedDB|ExportButton|\.csv|exportList/);
  assert.doesNotMatch(all, /useAgentFill|assistant/i);
  const saving = await source("lib/company/workers.ts");
  assert.doesNotMatch(saving.slice(saving.indexOf("export async function saveSheet")), /\.name|idNumber|phone:/);
  const copy = await source("lib/i18n/company-workers-copy.ts");
  assert.match(copy, /Wages are not paid here yet/);
  assert.match(copy, /لا تُدفع الأجور من هنا بعد/);
});

test("spec 373: every address checks its ids, and an ID number is opened with a command, never a read", async () => {
  const routes = await files("app/api/company/workers");
  assert.equal(routes.length, 15);
  for (const route of routes) {
    assert.match(route, /sessionCommand|sessionRead/);
    if (/params/.test(route)) assert.match(route, /attendanceNotFound\(\)/);
  }
  const number = await source("app/api/company/workers/[workerId]/show-number/route.ts");
  assert.match(number, /export async function POST/);
  assert.doesNotMatch(number, /export async function GET/);
});
