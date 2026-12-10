import {
  csvCell,
  csvDateTime,
  EXPORT_LISTS,
  exportFileName,
  parseApprovalLog,
  reviewTimeSummary,
  toCsv,
} from "../src/app/(main)/dashboard/projects/[projectId]/design/design-exports.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const P = "11111111-1111-4111-8111-111111111111";
const D = "22222222-2222-4222-8222-222222222222";
const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("CSV cells are quoted when needed and formula starts are neutralised", () => {
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(3), "3");
  assert.equal(csvCell("S-101"), "S-101");
  assert.equal(csvCell('He said "no", twice'), '"He said ""no"", twice"');
  assert.equal(csvCell("line one\nline two"), '"line one\nline two"');
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell("+20 100"), "'+20 100");
  assert.equal(csvCell("-1"), "'-1");
  assert.equal(csvCell("@cmd"), "'@cmd");
  assert.equal(csvCell("ملاحظة, جوهرية"), '"ملاحظة, جوهرية"');

  const file = toCsv(["A", "B"], [["1", null]]);
  assert.ok(file.startsWith("﻿"), "byte-order mark so spreadsheets read Arabic");
  assert.equal(file, "﻿A,B\r\n1,\r\n");
});

test("dates are written in the project time zone and file names stay ASCII", () => {
  assert.equal(csvDateTime("2026-12-05T09:00:00.000000Z", "Africa/Cairo"), "2026-12-05 11:00");
  assert.equal(csvDateTime("2026-12-05T23:30:00Z", "UTC"), "2026-12-05 23:30");
  assert.equal(csvDateTime(null, "UTC"), "");
  assert.equal(csvDateTime("not a date", "UTC"), "");
  assert.equal(
    exportFileName("approval-log", P, new Date("2026-12-06T10:00:00Z")),
    "approval-log-11111111-2026-12-06.csv",
  );
  assert.deepEqual([...EXPORT_LISTS], ["drawings", "comments", "transmittals", "approval-log", "review-times"]);
});

test("the approval log is read only when every row is understood", () => {
  const row = {
    decisionId: D,
    drawingId: D,
    drawingNumber: "S-101",
    drawingTitle: "Ground floor slab",
    discipline: "structural",
    revisionId: D,
    revisionCode: "P01",
    decision: "approved",
    reason: null,
    technicalSignerLabel: "Nile Evaluator",
    decidedByLabel: "Nile CEO",
    decidedAt: "2026-12-05T09:00:00.000000Z",
    receivedAt: null,
    reviewDays: null,
  };
  const log = parseApprovalLog({ projectId: P, disciplines: 5, truncated: false, items: [row] });
  assert.equal(log.items[0].drawingNumber, "S-101");
  assert.equal(parseApprovalLog({ projectId: P, disciplines: 5, truncated: false, items: [] }).items.length, 0);
  for (const bad of [
    { ...row, decision: "maybe" },
    { ...row, discipline: "electrical" },
    { ...row, decisionId: "nope" },
    { ...row, reason: 4 },
    { ...row, decidedAt: "yesterday" },
    { ...row, receivedAt: "2026-12-04T09:00:00Z" },
    { ...row, reviewDays: 1 },
    { ...row, receivedAt: "2026-12-04T09:00:00Z", reviewDays: -1 },
    { ...row, receivedAt: "soon", reviewDays: 1 },
  ]) {
    assert.equal(parseApprovalLog({ projectId: P, disciplines: 5, truncated: false, items: [bad] }), null);
  }
  assert.equal(parseApprovalLog({ projectId: P, disciplines: 0, truncated: false, items: [] }), null);
  assert.equal(parseApprovalLog({ projectId: "x", disciplines: 5, truncated: false, items: [] }), null);
});

test("the download route reads with the session, records the export first and sends nothing if it cannot", async () => {
  const route = await source("app/api/projects/[projectId]/design/exports/[list]/route.ts");
  assert.match(route, /requestHasTrustedOrigin\(request\) \|\| !requestHasValidCsrf\(request\)/);
  const recordAt = route.indexOf("/design/exports`, {");
  const sendAt = route.indexOf("new NextResponse(toCsv(");
  assert.ok(recordAt > 0 && sendAt > recordAt, "the export is recorded before the file is built into a response");
  assert.match(route, /if \(recorded\.status !== "ok"\) return json\("not-recorded", 502\)/);
  assert.match(route, /format: "csv"/);
  assert.match(route, /"Content-Disposition": `attachment; filename=/);
  for (const read of [
    "projectDesignDrawings(handle",
    "projectDesignComments(handle",
    "/design/transmittals`",
    "/design/approval-log`",
  ]) {
    assert.ok(route.includes(read), `reads ${read} with the caller's session`);
  }

  const print = await source("app/api/projects/[projectId]/design/exports/route.ts");
  assert.match(print, /isOneOf\(\["comments", "review-times"\]\)/);
  assert.match(print, /isOneOf\(\["print"\]\)/);
  const printable = await source(
    "app/(main)/dashboard/projects/[projectId]/design/comments/print/printable-comment-register.tsx",
  );
  assert.ok(
    printable.indexOf('format: "print"') < printable.indexOf("window.print()"),
    "the print is recorded before the print dialog opens",
  );
  assert.match(printable, /data-site-print-root/);
});

test("each design list has its export, and both languages carry every export label", async () => {
  const base = "app/(main)/dashboard/projects/[projectId]/design";
  assert.match(
    await source(`${base}/page.tsx`),
    /<ExportCsvButton locale=\{locale\} projectId=\{projectId\} list="drawings" \/>/,
  );
  // Owner pick 9 Dec 2026: the approval log is reached from the Design tabs.
  assert.match(await source(`${base}/layout.tsx`), /\$\{base\}\/approval-log`/);
  const comments = await source(`${base}/comments/page.tsx`);
  assert.match(comments, /list="comments"/);
  assert.match(comments, /\/design\/comments\/print`/);
  assert.match(await source(`${base}/transmittals/page.tsx`), /list="transmittals"/);
  assert.match(await source(`${base}/approval-log/page.tsx`), /list="approval-log"/);

  const locale = await source("lib/i18n/dashboard-locale.ts");
  const blocks = locale.split("    designExports: {\n").slice(1);
  assert.equal(blocks.length, 2, "one block per language");
  const keys = blocks.map((block) =>
    [...block.slice(0, block.indexOf("\n    },\n")).matchAll(/^ {6,10}("?[a-zA-Z-]+"?):/gm)].map((m) => m[1]).join(","),
  );
  assert.equal(keys[0], keys[1], "English and Arabic have the same export labels");
  assert.ok(keys[0].includes("downloadCsv") && keys[0].includes("approvalColumns") && keys[0].includes("print"));
});

test("the activity log downloads with the reader's own filter, recorded first, and both languages label it", async () => {
  const route = await source("app/api/projects/[projectId]/exports/[list]/route.ts");
  assert.match(route, /requestHasTrustedOrigin\(request\) \|\| !requestHasValidCsrf\(request\)/);
  const recordAt = route.indexOf("/api/v1/projects/${projectId}/exports`, {");
  const sendAt = route.indexOf("new NextResponse(toCsv(");
  assert.ok(recordAt > 0 && sendAt > recordAt, "the download is recorded before the file is sent");
  assert.match(route, /if \(recorded\.status !== "ok"\) return json\("not-recorded", 502\)/);
  assert.match(
    route,
    /activityApiPath\(projectId, \{ phase, before \}\)/,
    "reads the same filtered log the screen shows",
  );
  assert.match(
    route,
    /if \(page >= MAX_ACTIVITY_PAGES\) return "unavailable"/,
    "a log too long is refused, not cut short",
  );

  const page = await source("app/(main)/dashboard/projects/[projectId]/activity/page.tsx");
  assert.match(page, /list="activity-log"/);
  assert.match(page, /exports\/activity-log\$\{query\.phase \? `\?phase=\$\{query\.phase\}` : ""\}/);

  const locale = await source("lib/i18n/dashboard-locale.ts");
  assert.equal(locale.match(/"project\.export\.activity-log": /g)?.length, 2);
  assert.equal(locale.match(/ {6}csvColumns: \{\n {8}when: /g)?.length, 2);
});

test("the review-time report counts only decided reviews with a recorded receipt, per discipline and overall", () => {
  const item = (discipline, reviewDays) => ({
    decisionId: D,
    drawingId: D,
    drawingNumber: "S-101",
    drawingTitle: "Slab",
    discipline,
    revisionId: D,
    revisionCode: "P01",
    decision: "approved",
    reason: null,
    technicalSignerLabel: null,
    decidedByLabel: null,
    decidedAt: "2026-12-05T09:00:00Z",
    receivedAt: reviewDays === null ? null : "2026-12-01T09:00:00Z",
    reviewDays,
  });
  const report = reviewTimeSummary([
    item("structural", 1),
    item("structural", 2.5),
    item("mep", 4),
    item("civil", null),
  ]);
  assert.deepEqual(report.disciplines, [
    { discipline: "structural", decided: 2, averageDays: 1.75, longestDays: 2.5 },
    { discipline: "mep", decided: 1, averageDays: 4, longestDays: 4 },
  ]);
  assert.deepEqual(report.overall, { decided: 3, averageDays: 2.5, longestDays: 4 });
  assert.equal(report.reviews.length, 3);
  assert.equal(report.withoutReceipt, 1);
  assert.deepEqual(reviewTimeSummary([]).overall, { decided: 0, averageDays: null, longestDays: null });
});

test("the review-time report has its page, CSV and recorded print, reached from the approval log", async () => {
  const base = "app/(main)/dashboard/projects/[projectId]/design";
  const printable = await source(`${base}/review-times/printable-review-times.tsx`);
  assert.ok(
    printable.indexOf('list: "review-times"') < printable.indexOf("window.print()"),
    "recorded before printing",
  );
  assert.match(printable, /data-site-print-root/);
  assert.match(printable, /<ExportCsvButton locale=\{locale\} projectId=\{projectId\} list="review-times" \/>/);
  assert.match(await source(`${base}/approval-log/page.tsx`), /\/design\/review-times`/);
  const route = await source("app/api/projects/[projectId]/design/exports/[list]/route.ts");
  assert.match(route, /if \(list === "review-times"\)/);
  const locale = await source("lib/i18n/dashboard-locale.ts");
  assert.equal(locale.match(/"design\.export\.review-times": /g)?.length, 2);
});

test("the payment ledger downloads the Payments page ledger for that contract, recorded first, in both languages", async () => {
  const route = await source("app/api/projects/[projectId]/exports/[list]/route.ts");
  assert.match(route, /const LISTS = \["activity-log", "payment-ledger", "payment-accounting"\] as const;/);
  assert.match(route, /approvedPaymentLedger\(handle, contractId, timeZone\)/, "same reader as the Payments page");
  assert.match(
    route,
    /contracts\.contracts\.some\(\(item\) => item\.id === contractId\)/,
    "the contract must be on this project",
  );
  assert.match(route, /\.\.\.\(contractId \? \{ contractId \} : \{\}\)/, "the record names the contract");
  const ledger = await source(
    "app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/payment-ledger.ts",
  );
  assert.match(ledger, /paymentIpcStatusHistory\(handle, contractId\)/);
  const overview = await source(
    "app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/payments-overview.tsx",
  );
  assert.match(overview, /list="payment-ledger"/);
  assert.match(overview, /exports\/payment-ledger\?contract=\$\{encodeURIComponent\(contractId\)\}/);
  const locale = await source("lib/i18n/dashboard-locale.ts");
  assert.equal(locale.match(/"payments\.export\.payment-ledger": /g)?.length, 2);
  assert.equal(locale.match(/ {8}ledgerCsv: \{\n/g)?.length, 2);
});
